/**
 * Research workspace: project records, codes, the eight stages and study designs.
 * Every project item (paper, search, section…) is its own record, keyed by uid(),
 * so edits made on two devices never overwrite each other.
 */
import { db, RESEARCH_CHILD_TABLES } from '../db/db';
import type { ResearchProject, ResearchSection } from '../db/types';
import { nowIso, uid } from './utils';

// ---------------------------------------------------------------------------
// projects
// ---------------------------------------------------------------------------

const codeNum = (code: string) => Number(code.split('-')[2]) || 0;

/** Next display code RES-YYYY-NNN. Display only: the key is always a uid(). */
export async function nextProjectCode(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `RES-${year}-`;
  let max = 0;
  await db.researchProjects.where('code').startsWith(prefix).each((p) => (max = Math.max(max, codeNum(p.code))));
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export async function createProject(title: string): Promise<ResearchProject> {
  const now = nowIso();
  const p: ResearchProject = {
    id: uid(),
    code: await nextProjectCode(),
    title: title.trim() || 'Untitled project',
    stage: 1,
    status: 'Active',
    framework: 'PICO',
    pico: {},
    ideaValidated: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.researchProjects.add(p);
  return p;
}

/**
 * Two offline devices can hand out the same code. Keep both records and give
 * the newer one the next free number. Runs after each sync and on opening Research.
 */
export async function fixDuplicateCodes(): Promise<void> {
  const all = await db.researchProjects.toArray();
  const byCode = new Map<string, ResearchProject[]>();
  for (const p of all) byCode.set(p.code, [...(byCode.get(p.code) ?? []), p]);
  for (const [code, list] of byCode) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const prefix = code.slice(0, code.lastIndexOf('-') + 1);
    for (const p of list.slice(1)) {
      let max = 0;
      await db.researchProjects.where('code').startsWith(prefix).each((x) => (max = Math.max(max, codeNum(x.code))));
      await db.researchProjects.update(p.id, { code: `${prefix}${String(max + 1).padStart(3, '0')}` });
    }
  }
}

/** What deleting a project removes, for the confirmation. */
export async function projectContents(projectId: string) {
  const count = (t: (typeof RESEARCH_CHILD_TABLES)[number]) => db.table(t).where('projectId').equals(projectId).count();
  return {
    papers: await count('researchPapers'),
    searches: await count('researchSearches'),
    sections: await count('researchSections'),
    variables: await count('researchVariables'),
    outputs: await count('researchOutputs'),
    checks: await count('researchChecks'),
    tasks: await db.protocolTasks.where('protocolId').equals(projectId).count(),
    interview: Object.values(((await db.meta.get(`interview:${projectId}`))?.value as { answers?: Record<string, { a?: string }> } | undefined)?.answers ?? {}).filter((x) => x.a?.trim()).length,
  };
}

/** Deletes a project and all of its own records in one go. A linked PROSPERO protocol is never touched. */
export async function deleteProject(projectId: string): Promise<void> {
  const tables = [db.researchProjects, db.protocolTasks, db.meta, ...RESEARCH_CHILD_TABLES.map((t) => db.table(t))];
  await db.transaction('rw', tables, async () => {
    for (const t of RESEARCH_CHILD_TABLES) await db.table(t).where('projectId').equals(projectId).delete();
    // project tasks live in protocolTasks, keyed by the project's id
    await db.protocolTasks.where('protocolId').equals(projectId).delete();
    await db.meta.delete(`interview:${projectId}`); // its interview prep
    await db.researchProjects.delete(projectId);
  });
}

// ---------------------------------------------------------------------------
// the eight stages
// ---------------------------------------------------------------------------

export interface StageInfo {
  n: number;
  name: string;
  goal: string;
  /** the "before you move on" confirmations */
  gates: { id: string; text: string }[];
}

export const STAGES: StageInfo[] = [
  { n: 1, name: 'Brainstorm', goal: 'Collect ideas that suit your level and setting, then choose one to test.', gates: [{ id: 'g1', text: 'I understand this idea is not validated until I have searched PubMed in stage 2.' }] },
  { n: 2, name: 'PubMed search', goal: 'Write a broad and a narrow search, run them in PubMed yourself, and log what you find.', gates: [{ id: 'g2', text: 'I ran the search in PubMed myself and logged the date and number of results.' }] },
  { n: 3, name: 'Read and find the gap', goal: 'Screen titles and abstracts, pick a few scaffold papers, read them in full and name the gap.', gates: [{ id: 'g3a', text: 'The gap is written in my own words.' }, { id: 'g3b', text: 'I have opened and read every paper I rely on.' }] },
  { n: 4, name: 'Aim and PICO', goal: 'Turn the gap into one clear question and aim, with its framework and outcomes.', gates: [{ id: 'g4', text: 'One primary outcome is named.' }] },
  { n: 5, name: 'Design and skeleton', goal: 'Choose a design and build the paper’s skeleton before writing anything.', gates: [{ id: 'g5', text: 'The skeleton exists and I have checked its word targets against the journal’s limits.' }] },
  { n: 6, name: 'Data sheet and flowchart', goal: 'List the variables you will collect, tied to your outcomes, and sketch the study flow.', gates: [{ id: 'g6', text: 'No identifier columns remain in the data sheet.' }] },
  { n: 7, name: 'Prepare data safely', goal: 'Make sure nothing identifiable ever leaves approved systems; share only summary figures.', gates: [{ id: 'g7', text: 'Every item on the anonymisation checklist is confirmed.' }] },
  { n: 8, name: 'Draft by section', goal: 'Write one section at a time from your outline, your model example and your own results.', gates: [{ id: 'g8', text: 'I checked the draft line by line against my own results.' }] },
];

export const stageName = (n: number) => STAGES[n - 1]?.name ?? '';

/** Stage 7 anonymisation checklist (all must be confirmed). */
export const ANON_CHECKLIST = [
  { id: 'anon1', text: 'Patient-level data stays in my institution’s approved system. Nothing is copied into this app or any AI tool.' },
  { id: 'anon2', text: 'Names, dates of birth, hospital numbers (MRN / file numbers), national ID or Iqama numbers, phone numbers and addresses are removed.' },
  { id: 'anon3', text: 'Exact dates are replaced with ages or days from baseline.' },
  { id: 'anon4', text: 'Rare details that could point to one person (unusual job, rare condition in a small town) are removed or grouped.' },
  { id: 'anon5', text: 'I understand that pseudonymised (coded) data is not anonymised.' },
  { id: 'anon6', text: 'Anything I share for help is aggregated: counts, percentages, means — never rows.' },
  { id: 'anon7', text: 'Ethics or institutional review requirements, and any consent or waiver, are confirmed.' },
  { id: 'anon8', text: 'Statistics will be run by me (or my statistician) in proper software; AI figures are treated as provisional.' },
];

/** Before a section can be marked Final. */
export const FINAL_CHECKS = [
  { id: 'f-lines', text: 'I checked every line against my own results.' },
  { id: 'f-read', text: 'I opened and read every paper cited in this section.' },
  { id: 'f-stats', text: 'I re-ran any statistics here myself in proper software (or there are none).' },
];

export const SECTION_STATUSES: ResearchSection['status'][] = ['Not started', 'Drafting', 'AI draft, unchecked', 'Checked against my results', 'Final'];

export const countPlaceholders = (text = '') => (text.match(/\[Reference\]/gi) ?? []).length;

/** Why a section can't be Final yet (empty = it can). */
export function finalBlockers(s: Pick<ResearchSection, 'draft' | 'checks' | 'status'>, unverifiedAiText: boolean): string[] {
  const out: string[] = [];
  const n = countPlaceholders(s.draft);
  if (n) out.push(`${n} [Reference] placeholder${n === 1 ? '' : 's'} still to replace with real citations.`);
  if (unverifiedAiText || s.status === 'AI draft, unchecked') out.push('There is AI text you haven’t checked yet.');
  for (const c of FINAL_CHECKS) if (!s.checks.includes(c.id)) out.push(`Not ticked: “${c.text}”`);
  return out;
}

// ---------------------------------------------------------------------------
// study designs and their skeletons (own wording; word targets are suggestions)
// ---------------------------------------------------------------------------

export interface Design {
  id: string;
  name: string;
  guideline?: string;
  observational?: boolean;
  systematicReview?: boolean;
  sections: { name: string; words: number; outline: string }[];
}

const S = (name: string, words: number, outline: string) => ({ name, words, outline });
const ABSTRACT = (w = 250) => S('Abstract', w, 'Background in one or two lines\nWhat you did\nMain result with numbers\nWhat it means');
const CONCL = S('Conclusion', 100, 'The one-sentence answer to your question\nWhat should change or be studied next');
const INTRO = S('Introduction', 400, 'Why the condition or problem matters\nWhat is known (with real citations)\nThe gap you found\nYour aim, in one sentence');
const DISC = S('Discussion', 900, 'Main finding in plain words\nHow it compares with earlier studies\nPossible explanations\nStrengths and limitations\nWhat it means for practice and for research');

const OBS_METHODS = (extra = '') =>
  S('Methods', 700, `Design and setting\nParticipants: inclusion and exclusion criteria\nVariables and how each outcome was defined\nData source and collection\nSample size reasoning\nStatistical analysis\nEthics approval and consent or waiver${extra}`);
const OBS_RESULTS = S('Results', 600, 'Participants and flow (numbers at each step)\nBaseline characteristics (table)\nPrimary outcome\nSecondary outcomes\nSubgroup or sensitivity analyses, if planned');

export const DESIGNS: Design[] = [
  { id: 'case-report', name: 'Case report', guideline: 'CARE', sections: [ABSTRACT(150), S('Introduction', 200, 'Why this case is worth reading\nWhat is usually seen'), S('Case presentation', 500, 'History and examination\nInvestigations (histology, dermoscopy, bloods)\nDiagnosis and differentials\nTreatment\nFollow-up and outcome'), S('Discussion', 500, 'What is new or unusual\nComparison with reported cases\nLessons for practice'), CONCL, S('Patient consent statement', 40, 'Written consent for publication, including any images')] },
  { id: 'case-series', name: 'Case series', guideline: 'CARE (adapted)', observational: true, sections: [ABSTRACT(200), INTRO, S('Methods', 400, 'How cases were identified\nTime period and setting\nWhat was recorded for each case\nEthics'), S('Results', 500, 'Summary table of cases\nShared features\nNotable differences'), DISC, CONCL] },
  { id: 'retro-obs', name: 'Retrospective observational study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nRecords reviewed and time window'), OBS_RESULTS, DISC, CONCL] },
  { id: 'pro-obs', name: 'Prospective observational study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nFollow-up schedule and losses to follow-up'), OBS_RESULTS, DISC, CONCL] },
  { id: 'cross-sectional', name: 'Cross-sectional study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nSampling method'), OBS_RESULTS, DISC, CONCL] },
  { id: 'survey', name: 'Survey study', guideline: 'CHERRIES / CROSS', observational: true, sections: [ABSTRACT(), INTRO, S('Methods', 700, 'Target population and sampling\nQuestionnaire development and piloting\nHow it was distributed and when\nResponse rate calculation\nAnalysis\nEthics and consent'), S('Results', 600, 'Response rate\nRespondent characteristics\nMain answers (tables)\nComparisons between groups'), DISC, CONCL] },
  { id: 'descriptive', name: 'Descriptive study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS(), S('Results', 500, 'Who was included\nFrequencies and proportions\nPatterns worth noting'), DISC, CONCL] },
  { id: 'correlational', name: 'Correlational study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nWhich associations were tested and how'), S('Results', 600, 'Participants\nAssociations with effect sizes and confidence intervals\nAdjusted analyses'), DISC, CONCL] },
  { id: 'audit', name: 'Clinical audit', guideline: 'SQUIRE (for QI reports)', sections: [ABSTRACT(200), S('Introduction', 300, 'The standard being audited and its source\nWhy it matters locally'), S('Methods', 400, 'Audit criteria and target\nSample and time period\nData collection tool'), S('Results', 400, 'Compliance against each criterion\nComparison with the target'), S('Action plan and re-audit', 300, 'Changes agreed\nWho, by when\nRe-audit date'), DISC, CONCL] },
  { id: 'case-control', name: 'Case-control study', guideline: 'STROBE', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nHow cases and controls were defined and matched'), S('Results', 600, 'Cases and controls (flow)\nCharacteristics\nExposure comparison with odds ratios\nAdjusted analysis'), DISC, CONCL] },
  { id: 'before-after', name: 'Before-and-after study', guideline: 'SQUIRE / TREND', sections: [ABSTRACT(), INTRO, S('Methods', 600, 'Setting\nThe change introduced and when\nBefore and after periods\nOutcome measures\nAnalysis'), S('Results', 500, 'Before versus after for each outcome\nUnintended effects'), DISC, CONCL] },
  { id: 'comparative', name: 'Comparative study', guideline: 'STROBE (or CONSORT if randomised)', observational: true, sections: [ABSTRACT(), INTRO, OBS_METHODS('\nHow groups were formed'), S('Results', 600, 'Groups and their baseline characteristics\nOutcomes by group with effect sizes'), DISC, CONCL] },
  { id: 'feasibility', name: 'Feasibility study', guideline: 'CONSORT extension for pilot and feasibility trials', sections: [ABSTRACT(), INTRO, S('Methods', 600, 'Feasibility questions (recruitment, retention, acceptability)\nProgression criteria\nProcedures\nAnalysis (mainly descriptive)'), S('Results', 500, 'Recruitment and retention rates\nAcceptability\nProblems found'), S('Discussion', 700, 'Was it feasible?\nWhat to change for the main study\nLimitations'), CONCL] },
  { id: 'pilot', name: 'Pilot study', guideline: 'CONSORT extension for pilot and feasibility trials', sections: [ABSTRACT(), INTRO, S('Methods', 600, 'Objectives of the pilot\nParticipants and procedures\nOutcome measures being tested\nAnalysis'), S('Results', 500, 'Participants\nProcess findings\nPreliminary outcome data (clearly labelled as preliminary)'), S('Discussion', 700, 'Lessons for the full study\nLimitations'), CONCL] },
  { id: 'sr', name: 'Systematic review without meta-analysis', guideline: 'PRISMA 2020 and SWiM', systematicReview: true, sections: [ABSTRACT(300), INTRO, S('Methods', 900, 'Protocol registration (PROSPERO)\nEligibility criteria (PICO)\nInformation sources and dates searched\nSearch strategy (full strings in the appendix)\nScreening and selection\nData extraction\nRisk of bias assessment\nSynthesis without meta-analysis (grouping and how results were summarised)'), S('Results', 800, 'Study selection (PRISMA flow)\nStudy characteristics (table)\nRisk of bias\nSynthesis by outcome'), DISC, CONCL] },
  { id: 'sr-ma', name: 'Systematic review with meta-analysis', guideline: 'PRISMA 2020', systematicReview: true, sections: [ABSTRACT(300), INTRO, S('Methods', 1000, 'Protocol registration (PROSPERO)\nEligibility criteria (PICO)\nInformation sources and dates searched\nSearch strategy (full strings in the appendix)\nScreening and selection\nData extraction\nRisk of bias assessment\nEffect measures and model choice\nHeterogeneity\nPublication bias and sensitivity analyses\nCertainty of evidence (GRADE)'), S('Results', 900, 'Study selection (PRISMA flow)\nStudy characteristics\nRisk of bias\nPooled results with forest plots\nHeterogeneity and sensitivity analyses\nCertainty of evidence'), DISC, CONCL] },
];

export const designById = (id?: string) => DESIGNS.find((d) => d.id === id);

/** Drafting order for stage 8 (the skeleton keeps its own reading order). */
export const DRAFT_ORDER = ['Abstract', 'Introduction', 'Methods', 'Results', 'Discussion', 'Conclusion'];

/** Builds the skeleton's sections for a design. Existing sections are never replaced. */
export async function buildSkeleton(projectId: string, designId: string): Promise<number> {
  const d = designById(designId);
  if (!d) return 0;
  const existing = await db.researchSections.where('projectId').equals(projectId).toArray();
  const have = new Set(existing.map((s) => s.name.toLowerCase()));
  const now = nowIso();
  const order = (name: string, i: number) => {
    const k = DRAFT_ORDER.indexOf(name);
    return k >= 0 ? k : DRAFT_ORDER.length + i;
  };
  const add = d.sections
    .filter((s) => !have.has(s.name.toLowerCase()))
    .map((s, i): ResearchSection => ({ id: uid(), projectId, name: s.name, order: order(s.name, i) + existing.length, wordTarget: s.words, outline: s.outline, status: 'Not started', checks: [], createdAt: now, updatedAt: now }));
  if (add.length) await db.researchSections.bulkAdd(add);
  return add.length;
}

// ---------------------------------------------------------------------------
// checks ("before you move on", anonymisation, warnings)
// ---------------------------------------------------------------------------

export const checkKey = (projectId: string, checkId: string) => `${projectId}|${checkId}`;

export async function setCheck(projectId: string, checkId: string, on: boolean) {
  const id = checkKey(projectId, checkId);
  if (on) await db.researchChecks.put({ id, projectId, checkId, confirmedAt: nowIso() });
  else await db.researchChecks.delete(id);
}

/** Gates for stages up to and including the current one that aren't confirmed yet. */
export function openGates(project: Pick<ResearchProject, 'stage'>, confirmed: Set<string>): { stage: number; id: string; text: string }[] {
  return STAGES.filter((s) => s.n <= project.stage).flatMap((s) => s.gates.filter((g) => !confirmed.has(g.id)).map((g) => ({ stage: s.n, ...g })));
}

// ---------------------------------------------------------------------------
// stage 6: identifier variables
// ---------------------------------------------------------------------------

const IDENTIFIER_VARS: [RegExp, string][] = [
  [/\b(full\s*)?name\b|patient\s*name|first\s*name|surname/i, 'a study ID assigned in your approved system (kept there, not here)'],
  [/\b(dob|date\s*of\s*birth|birth\s*date)\b/i, 'age in years'],
  [/\b(mrn|medical\s*record|file\s*(no|number)|hospital\s*(no|number|id))\b/i, 'a study ID assigned in your approved system'],
  [/\b(national\s*id|iqama|passport|nid|ssn)\b/i, 'remove it (nationality or residency group if needed)'],
  [/\b(phone|mobile|tel|email|e-mail)\b/i, 'remove it'],
  [/\b(address|street|postcode|zip)\b/i, 'region or city only'],
  [/\b(photo|image|picture|clinical\s*photograph)\b/i, 'a coded description (e.g. lesion site and size)'],
  [/\b(visit|admission|discharge|clinic|exact|procedure)\s*date\b|\bdate\s*of\s*(visit|admission|surgery)\b/i, 'days since baseline'],
];

/** If a variable name looks like an identifier, a safer alternative to use. */
export function identifierSuggestion(name: string): string | null {
  for (const [re, alt] of IDENTIFIER_VARS) if (re.test(name)) return alt;
  return null;
}

// ---------------------------------------------------------------------------
// stage 2: search string helpers
// ---------------------------------------------------------------------------

export const pubmedUrl = (q: string) => `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(q.trim())}`;

/** Narrower: field-tag free words to title/abstract and add a limit to humans and recent years. */
export function tighten(q: string): string {
  let s = q.trim();
  if (!s) return s;
  if (!/\[(tiab|ti)\]/i.test(s)) s = s.replace(/"([^"]+)"(?!\[)/g, '"$1"[tiab]');
  if (!/humans\[mh\]/i.test(s)) s = `(${s}) AND humans[mh]`;
  if (!/\[dp\]/i.test(s)) {
    const y = new Date().getFullYear();
    s = `${s} AND ${y - 10}:${y}[dp]`;
  }
  return s;
}

/** Broader: drop limits and widen title-only tags to title/abstract. */
export function loosen(q: string): string {
  return q
    .replace(/\s+AND\s+humans\[mh\]/gi, '')
    .replace(/\s+AND\s+\d{4}:\d{4}\[dp\]/gi, '')
    .replace(/\[ti\]/gi, '[tiab]')
    .replace(/\[majr\]/gi, '[mh]')
    .replace(/^\((.*)\)$/s, '$1')
    .trim();
}
