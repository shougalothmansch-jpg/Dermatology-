/**
 * Foundations: builds a topic up from the very beginning, in teaching order —
 * what it is → who gets it → why → how it looks → variants → tests → what else
 * it could be → associations → treatment → outcome. Each step is one sentence
 * from your own textbook pages (read on this device only) plus a question on it.
 */
import { db } from '../db/db';
import type { Topic } from '../db/types';
import { buildPool, isUsableSentence, questionForSentence, splitSentences, type AutoQuestion, type TermKind } from './autoQuestions';

export interface Stage {
  id: string;
  label: string;
  /** what this stage teaches, shown when it starts */
  intro: string;
  /** recall prompt when a sentence has no good blank */
  prompt: string;
  re: RegExp;
}

export const STAGES: Stage[] = [
  {
    id: 'definition',
    label: 'Definition',
    intro: 'Start with what it is — the definition and the words used to describe it.',
    prompt: 'In one sentence, what is it?',
    re: /\b(defined as|definition|refers? to|is (?:an?|the) (?:\w+[- ])?(?:\w+ )?(?:disorder|disease|condition|dermatos[ie]s|eruption|infection|infestation|tumou?r|neoplasm|proliferation|syndrome|reaction|dermatitis|genodermatos[ie]s|vasculitis|panniculitis|lymphoma)|is characteri[sz]ed by|are characteri[sz]ed by|also (?:known|called|termed)|synonyms?|derives? from|term(?:ed)?\b)/gi,
  },
  {
    id: 'epidemiology',
    label: 'Who gets it',
    intro: 'Next: who gets it — how common it is, at what age and in whom.',
    prompt: 'Who typically gets it, and how common is it?',
    re: /\b(incidence|prevalence|affects?|affected|more common|less common|commonest|rare|uncommon|women|men|males?|females?|children|infants?|neonates?|adults|elderly|ages?|decades?|worldwide|population|ethnic|races?|familial|hereditary|inherited|autosomal|x-linked|risk factors?|predisposi\w*)\b/gi,
  },
  {
    id: 'cause',
    label: 'Cause & mechanism',
    intro: 'Now why it happens — causes, triggers and the mechanism behind it.',
    prompt: 'What causes it, and what is the mechanism?',
    re: /\b(caused by|causes?|causative|a?etiolog\w*|pathogen\w*|mechanism|mutations?|genes?|antibod\w*|autoantibod\w*|antigens?|cytokines?|t[- ]cells?|b[- ]cells?|immune|immunolog\w*|trigger\w*|precipitat\w*|induced|keratinocytes?|melanocytes?|IL-\d+\w?|TNF|interferon|virus|bacteria\w*|fungal|infection)\b/gi,
  },
  {
    id: 'clinical',
    label: 'Clinical features',
    intro: 'How it looks and feels — the lesions, where they appear and the symptoms.',
    prompt: 'Describe how it presents (morphology, sites, symptoms).',
    re: /\b(present(?:s|ing|ation)?|lesions?|papules?|plaques?|macules?|patch(?:es)?|vesicles?|bullae|blisters?|pustules?|nodules?|erosions?|ulcers?|crusts?|scal(?:e|es|ing|y)|erythema\w*|prurit\w*|itch\w*|pain\w*|distribution|sites?|scalp|trunk|extremit\w*|flexur\w*|extensor|face|nails?|mucos\w*|symmetric\w*|morpholog\w*|signs?|symptoms?|clinical(?:ly)?)\b/gi,
  },
  {
    id: 'variants',
    label: 'Variants',
    intro: 'Then the variants and subtypes, and how they differ.',
    prompt: 'What are its main variants or subtypes?',
    re: /\b(variants?|subtypes?|types?|forms?|classified|classification|clinical patterns?|localized|generali[sz]ed|juvenile|adult[- ]onset)\b/gi,
  },
  {
    id: 'tests',
    label: 'Tests & histology',
    intro: 'How it is confirmed — histology, immunofluorescence, bloods and other tests.',
    prompt: 'How would you confirm it (histology and tests)?',
    re: /\b(histolog\w*|histopatholog\w*|biops\w*|immunofluorescen\w*|DIF|IIF|serolog\w*|ELISA|laboratory|investigations?|dermoscop\w*|patch test\w*|KOH|culture|PCR|stain\w*|infiltrate|epidermis shows|dermis shows|spongiosis|acanthosis|parakeratosis|hyperkeratosis|interface)\b/gi,
  },
  {
    id: 'differential',
    label: 'Differential',
    intro: 'What else it could be — and how to tell them apart.',
    prompt: 'What are the main differentials, and what distinguishes them?',
    re: /\b(differential|distinguish\w*|differentiat\w*|mimic\w*|confused with|resembl\w*|unlike|in contrast)\b/gi,
  },
  {
    id: 'associations',
    label: 'Associations',
    intro: 'What it is linked with — associated diseases and complications.',
    prompt: 'What is it associated with, and what are the complications?',
    re: /\b(associated with|associations?|complications?|comorbid\w*|malignan\w*|risk of|linked to|coexist\w*|systemic involvement)\b/gi,
  },
  {
    id: 'management',
    label: 'Management',
    intro: 'How it is treated — first line, then the alternatives.',
    prompt: 'How is it managed (first line and alternatives)?',
    re: /\b(treat\w*|therap\w*|management|managed|first[- ]line|second[- ]line|topical|systemic|corticosteroids?|steroids?|dose|mg|respond\w*|phototherapy|PUVA|UVB|surgery|surgical|excision|antibiotics?|antifungals?|retinoids?|methotrexate|ciclosporin|cyclosporine|biologics?|avoid\w*)\b/gi,
  },
  {
    id: 'prognosis',
    label: 'Course & prognosis',
    intro: 'Finally, the course and outcome.',
    prompt: 'What is the usual course and prognosis?',
    re: /\b(prognos\w*|course|remission|relaps\w*|recurr?\w*|resolv\w*|self[- ]limit\w*|chronic|mortality|outcome|persist\w*|spontaneous\w*)\b/gi,
  },
];

export interface LessonItem {
  id: string; // stable within a topic: page + start of sentence
  stage: number;
  fileId: string;
  page: number;
  sentence: string;
  q: AutoQuestion | null;
}

export interface Lesson {
  topicId: string;
  stages: { stage: Stage; items: LessonItem[] }[];
}

const PER_STAGE = 4;

const STOPWORDS = /^(the|and|of|in|with|its|disease|disorder|syndrome|and|other|related|conditions?|disorders?|diseases?)$/i;

function topicWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.test(w))
    .map((w) => w.slice(0, Math.max(4, w.length - 2))); // crude stem: "psoriatic" ~ "psoriasis"
}

function count(re: RegExp, s: string): number {
  re.lastIndex = 0;
  return (s.match(re) ?? []).length;
}

/** Builds the lesson for a topic from its textbook pages (null if the topic has no indexed pages). */
export async function buildLesson(topic: Topic, otherTopicNames: string[]): Promise<Lesson | null> {
  if (!topic.pages?.length) return null;
  const rows: { fileId: string; page: number; text: string }[] = [];
  for (const p of topic.pages) rows.push(...(await db.pdfPages.where('[fileId+page]').between([p.fileId, p.from], [p.fileId, p.to], true, true).toArray()));
  if (!rows.length) return null;

  const words = topicWords(topic.name);
  const pool = buildPool(rows.map((r) => r.text));
  const extra: Partial<Record<TermKind, string[]>> = { definition: otherTopicNames.filter((n) => n.split(' ').length <= 5).slice(0, 40) };

  type Cand = { stage: number; score: number; fileId: string; page: number; pos: number; sentence: string };
  const cands: Cand[] = [];
  const seen = new Set<string>();
  let pos = 0;
  for (const r of rows) {
    for (const s of splitSentences(r.text)) {
      pos++;
      if (!isUsableSentence(s) || seen.has(s)) continue;
      seen.add(s);
      const lower = s.toLowerCase();
      const mentions = words.some((w) => lower.includes(w)) ? 1 : 0;
      let best = -1;
      let bestScore = 0;
      STAGES.forEach((st, i) => {
        const n = count(st.re, s);
        if (n > bestScore) {
          best = i;
          bestScore = n;
        }
      });
      if (best < 0) continue;
      // early in the chapter matters for definitions; naming the topic matters everywhere
      const early = best === 0 ? Math.max(0, 1.5 - pos / 40) : 0;
      cands.push({ stage: best, score: bestScore * 1.2 + mentions * 1.5 + early, fileId: r.fileId, page: r.page, pos, sentence: s });
    }
  }

  const stages = STAGES.map((stage, i) => {
    const picked = cands
      .filter((c) => c.stage === i)
      .map((c) => ({ c, q: questionForSentence(c.sentence, c.page, pool, extra) }))
      .sort((a, b) => b.c.score + (b.q ? 1 : 0) - (a.c.score + (a.q ? 1 : 0)))
      .slice(0, PER_STAGE)
      .sort((a, b) => a.c.pos - b.c.pos); // keep the book's own order inside a stage
    const items: LessonItem[] = picked.map(({ c, q }) => ({
      id: `${c.page}:${c.sentence.slice(0, 40)}`,
      stage: i,
      fileId: c.fileId,
      page: c.page,
      sentence: c.sentence,
      q,
    }));
    return { stage, items };
  }).filter((s) => s.items.length);

  return stages.length ? { topicId: topic.id, stages } : null;
}

// ---------------------------------------------------------------------------
// Progress — kept on this device (localStorage), per topic.
// ---------------------------------------------------------------------------

export interface FoundationProgress {
  /** stages fully passed, by stage id */
  done: string[];
  /** item ids answered correctly at least once */
  known: string[];
  /** mastery round passed */
  mastered?: boolean;
  savedToBank?: boolean;
  updatedAt: string;
}

const KEY = 'dermpath.foundations';

function readAll(): Record<string, FoundationProgress> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function getProgress(topicId: string): FoundationProgress {
  return readAll()[topicId] ?? { done: [], known: [], updatedAt: '' };
}

export function allProgress(): Record<string, FoundationProgress> {
  return readAll();
}

export function saveProgress(topicId: string, p: FoundationProgress) {
  try {
    const all = readAll();
    all[topicId] = { ...p, updatedAt: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable — progress lasts for this visit only */
  }
}

export function resetProgress(topicId: string) {
  try {
    const all = readAll();
    delete all[topicId];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/** Lenient check for typed answers: ignores case, punctuation and small typos. */
export function answerMatches(typed: string, answer: string): boolean {
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = n(answer);
  const t = n(typed);
  if (!t) return false;
  if (t === a || (a.length >= 4 && t.includes(a)) || (t.length >= 4 && a.includes(t) && t.length >= a.length * 0.7)) return true;
  return a.length >= 5 && distance(t, a) <= (a.length >= 10 ? 2 : 1);
}

function distance(x: string, y: string): number {
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...new Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++)
    for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length];
}
