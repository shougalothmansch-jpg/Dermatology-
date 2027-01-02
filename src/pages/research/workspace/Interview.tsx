import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../../../db/db';
import type { CvProject, ResearchProject } from '../../../db/types';
import { Empty, Modal, ProgressBar } from '../../../components/ui';
import { toast } from '../../../components/Toast';
import { askClaudeText, AskClaudeError } from '../../../lib/anthropic';
import { cap, IN_ARTIFACT } from '../../../lib/platform';
import { designById } from '../../../lib/research';
import {
  CONFIDENCE, emptyPrep, FACTS, mockInterviewPrompt, parseNumberedQuestions, prepKey, prepSheet, questionsFor,
  type Confidence, type InterviewPrep, type PrepKind, type PrepLevel, type PrepQuestion,
} from '../../../lib/interviewPrep';
import { useAutosave } from '../../../lib/useAutosave';
import { copyText, cx, downloadFile, nowIso, uid } from '../../../lib/utils';
import { LongField, useShareGuard } from './common';

// Interview prep for residency interviews. Stored per project in meta rows `interview:<id>`,
// so editing a CV project or research project never overwrites it (and it syncs and backs up with meta).

interface PrepItem {
  id: string;
  title: string;
  source: 'cv' | 'research';
  label: string;
  kind: PrepKind;
  talk: boolean;
  american: boolean;
  /** suggestions for the fact sheet from what the project already holds */
  hints: Record<string, string>;
}

function cvItem(p: CvProject): PrepItem {
  const kind: PrepKind = p.type === 'Case report' ? 'case' : p.type === 'Review' || p.type === 'Systematic review' ? 'review' : p.type === 'Letter' || p.type === 'Book chapter' || p.type === 'Award' ? 'other' : 'study';
  const output = [p.venue, p.status, p.year].filter(Boolean).join(' · ');
  return {
    id: p.id, title: p.title, source: 'cv', label: p.type, kind, american: false,
    talk: p.type === 'Poster' || p.type === 'Oral presentation',
    hints: { ...(p.role ? { role: p.role } : {}), ...(p.supervisor ? { team: `Supervisor: ${p.supervisor}` } : {}), ...(output ? { output } : {}) },
  };
}

function researchItem(p: ResearchProject): PrepItem {
  const d = designById(p.design);
  const kind: PrepKind = d?.id === 'case-report' || d?.id === 'case-series' ? 'case' : d?.systematicReview ? 'review' : 'study';
  const pico = [p.pico.p && `Population: ${p.pico.p}`, p.pico.i && `Intervention/exposure: ${p.pico.i}`, p.pico.c && `Comparison: ${p.pico.c}`, p.pico.o && `Outcome: ${p.pico.o}`].filter(Boolean).join('; ');
  const hints: Record<string, string> = {};
  if (p.question || p.aim) hints.question = (p.question || p.aim)!;
  if (p.gap) hints.why = p.gap;
  if (d) hints.design = d.name;
  if (pico) hints.data = pico;
  if (p.summary) hints.result = p.summary;
  if (p.role) hints.role = p.role;
  return { id: p.id, title: p.title, source: 'research', label: `${p.code}${d ? ` · ${d.name}` : ''}`, kind, talk: false, american: !!p.american, hints };
}

const answered = (p: InterviewPrep | undefined, qs: PrepQuestion[]) => qs.filter((q) => p?.answers[q.id]?.a?.trim()).length;
const confident = (p: InterviewPrep | undefined, qs: PrepQuestion[]) => qs.filter((q) => p?.answers[q.id]?.r === 2).length;

export function InterviewTab() {
  const [params, setParams] = useSearchParams();
  const cv = useLiveQuery(() => db.cvProjects.toArray(), []);
  const research = useLiveQuery(() => db.researchProjects.toArray(), []);
  const preps = useLiveQuery(async () => new Map((await db.meta.where('key').startsWith('interview:').toArray()).map((r) => [r.key.slice(10), r.value as InterviewPrep])), []);
  const items = useMemo(() => [...(cv ?? []).map(cvItem), ...(research ?? []).map(researchItem)], [cv, research]);
  const openId = params.get('p');
  const open = items.find((i) => i.id === openId);
  if (!cv || !research || !preps) return null;

  const go = (id?: string) => setParams(id ? { tab: 'interview', p: id } : { tab: 'interview' });
  if (open) return <PrepView key={open.id} item={open} onBack={() => go()} />;

  return (
    <div className="space-y-4">
      <div className="card p-4 sm:p-5">
        <div className="font-display text-lg text-slate-900 dark:text-white">Be ready to talk about your research</div>
        <p className="muted mt-1 text-sm">
          Interviewers check that you know your project inside out and that you really did the work. For each project: fill in the facts you should know without notes, answer the basic and in-depth questions in your own words, then practise until every answer is marked <b>Confident</b>.
        </p>
      </div>
      {items.length === 0 ? (
        <Empty title="No projects yet">Add your past projects under <b>CV projects</b> (papers, posters, case reports) or start one under <b>Projects</b>. They appear here automatically.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((i) => {
            const p = preps.get(i.id);
            const qs = questionsFor(i.kind, i.talk, p?.custom);
            const n = answered(p, qs), c = confident(p, qs);
            return (
              <li key={i.id}>
                <button className="card block h-full w-full p-4 text-left transition-shadow hover:shadow-lift sm:p-5" onClick={() => go(i.id)}>
                  <div className="muted text-xs">{i.source === 'cv' ? 'CV project' : 'Research project'} · {i.label}</div>
                  <div className="mt-0.5 font-display text-[1.05rem] leading-snug text-slate-900 dark:text-white">{i.title || 'Untitled project'}</div>
                  <div className="mt-3 flex items-center gap-2">
                    <ProgressBar value={qs.length ? (c / qs.length) * 100 : 0} />
                    <span className="shrink-0 text-xs tabular-nums">{c}/{qs.length} confident</span>
                  </div>
                  <div className="muted mt-1 text-xs">{n} of {qs.length} answered</div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PrepView({ item, onBack }: { item: PrepItem; onBack: () => void }) {
  const key = prepKey(item.id);
  const row = useLiveQuery(() => db.meta.get(key).then((r) => (r ? (r.value as InterviewPrep) : null)), [key]);
  const { value: prep, change, state } = useAutosave<InterviewPrep>({
    stored: row === undefined ? undefined : row ?? emptyPrep(item.id),
    rescueKey: `dermpath.interview.${item.id}`,
    pick: (v) => v,
    save: (v, _c, updatedAt) => db.meta.put({ key, value: { ...v, updatedAt } }),
  });
  const [view, setView] = useState<'facts' | 'questions' | 'practise'>('facts');
  const [level, setLevel] = useState<PrepLevel | 'all'>('all');
  const [mock, setMock] = useState(false);
  if (!prep) return null;
  const qs = questionsFor(item.kind, item.talk, prep.custom);
  const n = answered(prep, qs), c = confident(prep, qs);
  const setFact = (k: string, v: string) => change((p) => ({ facts: { ...p.facts, [k]: v } }));
  const setAnswer = (id: string, patch: { a?: string; r?: Confidence }) =>
    change((p) => ({ answers: { ...p.answers, [id]: { ...p.answers[id], ...patch, a: patch.a ?? p.answers[id]?.a ?? '', at: nowIso() } } }));
  const addCustom = (list: { q: string; covers?: string }[], lv: PrepLevel = 'rigorous') =>
    change((p) => ({ custom: [...p.custom, ...list.map((x) => ({ id: `u-${uid()}`, q: x.q, covers: x.covers, level: lv }))] }));
  const removeCustom = (id: string) =>
    change((p) => {
      const { [id]: _gone, ...answers } = p.answers;
      void _gone;
      return { custom: p.custom.filter((x) => x.id !== id), answers };
    });
  const factsDone = FACTS.filter((f) => prep.facts[f.key]?.trim()).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost btn-sm min-h-[44px]" onClick={onBack}>← All projects</button>
        <span className="muted ml-auto text-xs">{state === 'saved' ? 'Saved' : 'Saving…'}</span>
        <button className="btn-secondary min-h-[44px]" onClick={() => void downloadFile(`interview-prep-${(item.title || 'project').slice(0, 40).replace(/[^\w-]+/g, '-')}.md`, prepSheet(item.title, prep, qs), 'text/markdown')}>Save .md</button>
      </div>
      <div>
        <div className="muted text-xs">{item.source === 'cv' ? 'CV project' : 'Research project'} · {item.label}</div>
        <h2 className="font-display text-[1.6rem] leading-tight text-slate-900 dark:text-white">{item.title || 'Untitled project'}</h2>
        <div className="mt-2 flex items-center gap-2">
          <ProgressBar value={qs.length ? (c / qs.length) * 100 : 0} />
          <span className="shrink-0 text-xs tabular-nums">{c}/{qs.length} confident · {n} answered · {factsDone}/{FACTS.length} facts</span>
        </div>
      </div>
      <div role="radiogroup" aria-label="Section" className="grid grid-cols-3 gap-1 rounded-full border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
        {([['facts', 'Know it cold'], ['questions', 'Questions'], ['practise', 'Practise']] as const).map(([v, l]) => (
          <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={cx('min-h-[40px] rounded-full px-2 text-sm font-medium', view === v ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 dark:text-slate-400')}>{l}</button>
        ))}
      </div>

      {view === 'facts' && (
        <div className="card space-y-4 p-4 sm:p-6">
          <p className="muted text-sm">The details an interviewer expects you to know without looking. Write them in your own words and say them out loud until they come easily.</p>
          {FACTS.map((f) => (
            <div key={f.key}>
              <LongField label={f.label} value={prep.facts[f.key]} onChange={(v) => setFact(f.key, v)} placeholder={f.placeholder} rows={2} />
              {!prep.facts[f.key]?.trim() && item.hints[f.key] && (
                <button className="btn-ghost btn-sm mt-1 min-h-[36px] text-left" onClick={() => setFact(f.key, item.hints[f.key])}>
                  Use from project: <span className="muted">{item.hints[f.key].slice(0, 80)}{item.hints[f.key].length > 80 ? '…' : ''}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {view === 'questions' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select className="input w-auto" aria-label="Question level" value={level} onChange={(e) => setLevel(e.target.value as PrepLevel | 'all')}>
              <option value="all">All questions</option>
              <option value="basic">Basic</option>
              <option value="rigorous">In-depth</option>
            </select>
            <button className="btn-secondary min-h-[44px]" onClick={() => setMock(true)}>Mock interview questions</button>
          </div>
          {(['basic', 'rigorous'] as const).filter((l) => level === 'all' || level === l).map((l) => (
            <section key={l} className="space-y-3">
              <h3 className="font-display text-lg text-slate-900 dark:text-white">{l === 'basic' ? 'Basic' : 'In-depth'} <span className="muted text-sm font-normal">{l === 'basic' ? 'what almost every interviewer asks' : 'testing whether you really know the methods and limits'}</span></h3>
              {qs.filter((q) => q.level === l).map((q) => (
                <QuestionCard key={q.id} q={q} a={prep.answers[q.id]} onChange={(patch) => setAnswer(q.id, patch)} onRemove={q.id.startsWith('u-') ? () => removeCustom(q.id) : undefined} />
              ))}
            </section>
          ))}
          <AddQuestion onAdd={(q, lv) => addCustom([{ q }], lv)} />
        </>
      )}

      {view === 'practise' && <Practise qs={qs} prep={prep} onRate={(id, r) => setAnswer(id, { r })} onAnswer={(id, a) => setAnswer(id, { a })} />}

      <MockInterview open={mock} onClose={() => setMock(false)} item={item} prep={prep} onAdd={(list) => { addCustom(list); toast(`${list.length} question${list.length === 1 ? '' : 's'} added under In-depth`); setMock(false); }} />
    </div>
  );
}

function Rating({ r, onRate }: { r?: Confidence; onRate: (r: Confidence) => void }) {
  return (
    <div role="radiogroup" aria-label="How confident are you?" className="flex flex-wrap gap-1.5">
      {CONFIDENCE.map((c) => (
        <button key={c.r} role="radio" aria-checked={r === c.r} onClick={() => onRate(c.r)}
          className={cx('min-h-[40px] rounded-full border px-3 text-sm', r === c.r
            ? c.r === 2 ? 'border-emerald-600 bg-emerald-600 text-white' : c.r === 1 ? 'border-amber-500 bg-amber-500 text-amber-950' : 'border-rose-600 bg-rose-600 text-white'
            : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300')}>
          {c.label}
        </button>
      ))}
    </div>
  );
}

function QuestionCard({ q, a, onChange, onRemove }: { q: PrepQuestion; a?: InterviewPrep['answers'][string]; onChange: (p: { a?: string; r?: Confidence }) => void; onRemove?: () => void }) {
  return (
    <div className="card space-y-3 p-4 sm:p-5" data-question={q.id}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="muted text-xs">{q.group}</div>
          <div className="font-medium text-slate-900 dark:text-white">{q.q}</div>
        </div>
        {onRemove && <button className="btn-ghost btn-sm min-h-[36px]" onClick={onRemove} aria-label="Remove question">Remove</button>}
      </div>
      {q.covers && (
        <details className="text-sm">
          <summary className="cursor-pointer text-brand-700 dark:text-brand-300">What a strong answer covers</summary>
          <p className="muted mt-1">{q.covers}</p>
        </details>
      )}
      <LongField label="My answer" value={a?.a} onChange={(v) => onChange({ a: v })} rows={3} placeholder="Write it as you would say it. Bullet points are fine." />
      <Rating r={a?.r} onRate={(r) => onChange({ r })} />
    </div>
  );
}

function AddQuestion({ onAdd }: { onAdd: (q: string, level: PrepLevel) => void }) {
  const [q, setQ] = useState('');
  const [lv, setLv] = useState<PrepLevel>('rigorous');
  return (
    <div className="card space-y-2 p-4 sm:p-5">
      <label className="label" htmlFor="own-q">Add my own question</label>
      <input id="own-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. A question a mentor or past interviewer asked you" />
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" aria-label="Level of my question" value={lv} onChange={(e) => setLv(e.target.value as PrepLevel)}>
          <option value="basic">Basic</option>
          <option value="rigorous">In-depth</option>
        </select>
        <button className="btn-primary min-h-[44px]" disabled={!q.trim()} onClick={() => { onAdd(q.trim(), lv); setQ(''); }}>Add question</button>
      </div>
    </div>
  );
}

/** One question at a time, least confident first. Think (or say) your answer, then check it. */
function Practise({ qs, prep, onRate, onAnswer }: { qs: PrepQuestion[]; prep: InterviewPrep; onRate: (id: string, r: Confidence) => void; onAnswer: (id: string, a: string) => void }) {
  const [filter, setFilter] = useState<'weak' | 'all' | PrepLevel>('weak');
  const [shown, setShown] = useState(false);
  const [i, setI] = useState(0);
  // the order is fixed when practice starts or the filter changes, so rating a card doesn't reshuffle the deck
  const deck = useMemo(() => {
    const pool = qs.filter((q) => (filter === 'weak' ? prep.answers[q.id]?.r !== 2 : filter === 'all' ? true : q.level === filter));
    return pool.map((q) => ({ q, k: (prep.answers[q.id]?.r ?? -1) + Math.random() * 0.9 })).sort((a, b) => a.k - b.k).map((x) => x.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, qs.length]);
  const q = deck[Math.min(i, deck.length - 1)];
  const next = () => { setShown(false); setI((x) => x + 1); };
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [i]);

  return (
    <div className="space-y-3" ref={top}>
      <select className="input w-auto" aria-label="Practise which questions" value={filter} onChange={(e) => { setFilter(e.target.value as typeof filter); setI(0); setShown(false); }}>
        <option value="weak">Not yet confident</option>
        <option value="all">All questions</option>
        <option value="basic">Basic only</option>
        <option value="rigorous">In-depth only</option>
      </select>
      {!q || i >= deck.length ? (
        <div className="card p-5 text-center">
          <div className="font-display text-lg text-slate-900 dark:text-white">{deck.length ? 'Round done' : 'Nothing to practise here'}</div>
          <p className="muted mt-1 text-sm">{deck.length ? 'Go again, or switch to another set above.' : filter === 'weak' ? 'Every question is marked Confident. Try “All questions” for a full run-through.' : 'No questions in this set.'}</p>
          {deck.length > 0 && <button className="btn-primary mt-3 min-h-[44px]" onClick={() => { setI(0); setShown(false); }}>Start again</button>}
        </div>
      ) : (
        <div className="card space-y-4 p-5 sm:p-6">
          <div className="muted flex justify-between text-xs"><span>{q.level === 'basic' ? 'Basic' : 'In-depth'} · {q.group}</span><span className="tabular-nums">{i + 1} of {deck.length}</span></div>
          <div className="font-display text-xl leading-snug text-slate-900 dark:text-white">{q.q}</div>
          {!shown ? (
            <>
              <p className="muted text-sm">Answer out loud as if you were in the room, then check.</p>
              <button className="btn-primary min-h-[44px]" onClick={() => setShown(true)}>Show my answer</button>
            </>
          ) : (
            <>
              {q.covers && <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60"><b>A strong answer covers:</b> {q.covers}</div>}
              <LongField label="My answer" value={prep.answers[q.id]?.a} onChange={(v) => onAnswer(q.id, v)} rows={4} placeholder="No answer written yet. Write one now." />
              <div className="text-sm font-medium">How did that go?</div>
              <Rating r={prep.answers[q.id]?.r} onRate={(r) => { onRate(q.id, r); window.setTimeout(next, 250); }} />
            </>
          )}
          <div className="flex justify-end"><button className="btn-ghost btn-sm min-h-[40px]" onClick={next}>Skip →</button></div>
        </div>
      )}
    </div>
  );
}

function MockInterview({ open, onClose, item, prep, onAdd }: { open: boolean; onClose: () => void; item: PrepItem; prep: InterviewPrep; onAdd: (list: { q: string; covers?: string }[]) => void }) {
  const { guard, dialog } = useShareGuard();
  const [pasted, setPasted] = useState('');
  const [answer, setAnswer] = useState<{ text: string; done: boolean; error?: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const prompt = mockInterviewPrompt(item.title, prep.facts, item.american);
  const canAsk = IN_ARTIFACT && !!cap('sample');
  const text = pasted.trim() ? pasted : answer?.text ?? '';
  const found = parseNumberedQuestions(text);

  const ask = () => guard(item.id, prompt, async (t) => {
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    setAnswer({ text: '', done: false });
    try {
      const out = await askClaudeText(t, { signal: ctl.signal, onText: (x) => setAnswer({ text: x, done: false }) });
      setAnswer({ text: out, done: true });
    } catch (e) {
      const err = e instanceof AskClaudeError ? e : new AskClaudeError('Claude couldn’t answer.', 'error');
      setAnswer((a) => ({ text: a?.text ?? '', done: true, error: err.message }));
    }
  }, 'Ask Claude');

  return (
    <>
    <Modal open={open} onClose={onClose} title="Mock interview questions" wide
      footer={<>
        <button className="btn-secondary min-h-[44px]" onClick={onClose}>Close</button>
        <button className="btn-primary min-h-[44px]" disabled={!found.length} onClick={() => onAdd(found)}>Add {found.length || ''} to my questions</button>
      </>}>
      <div className="space-y-3">
        <p className="muted text-sm">An AI plays an interviewer and asks questions specific to this project, built from your “Know it cold” facts. Treat them as practice; they aren’t checked. Only your facts are sent, after a scan for patient identifiers.</p>
        <div className="flex flex-wrap gap-2">
          {canAsk && <button className="btn-primary min-h-[44px]" onClick={ask} disabled={answer?.done === false}>{answer?.done === false ? 'Asking…' : 'Ask Claude here'}</button>}
          <button className="btn-secondary min-h-[44px]" onClick={() => guard(item.id, prompt, async (t) => toast((await copyText(t)) ? 'Prompt copied — paste it into your AI tool' : 'Copy failed'), 'Copy prompt')}>Copy prompt</button>
        </div>
        {canAsk && <p className="muted text-xs">“Ask Claude here” uses your own Claude plan’s usage. It runs only when you tap it.</p>}
        <details className="text-sm"><summary className="cursor-pointer">Show prompt</summary><pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">{prompt}</pre></details>
        {answer && (
          <div className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
            <div className="whitespace-pre-wrap">{answer.text || 'Waiting for Claude…'}</div>
            {answer.error && <p className="mt-2 text-rose-600">{answer.error}</p>}
            {answer.done && <button className="btn-ghost btn-sm mt-2 min-h-[36px]" onClick={() => setAnswer(null)}>Clear</button>}
          </div>
        )}
        {(!answer || answer.done) && (
          <LongField label="Or paste the questions from another AI tool" value={pasted} onChange={setPasted} rows={5} placeholder={'1. First question\nStrong answer: …\n2. Second question…'} />
        )}
        {text && <p className="muted text-xs">{found.length ? `${found.length} numbered question${found.length === 1 ? '' : 's'} found.` : 'No numbered questions found yet.'}</p>}
      </div>
    </Modal>
    {dialog}
    </>
  );
}
