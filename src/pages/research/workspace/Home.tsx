import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db, getMeta, setMeta } from '../../../db/db';
import type { ResearchProject, ResearchStatus } from '../../../db/types';
import { Empty, Field, Modal, SaveStatus } from '../../../components/ui';
import { toast } from '../../../components/Toast';
import { createProject, designById, fixDuplicateCodes, openGates, STAGES, stageName } from '../../../lib/research';
import { DEFAULT_RULES } from '../../../lib/researchPrompts';
import { LEVELS, REMINDERS, remindersFor, type Reminder, type ReminderPlace } from '../../../lib/researchReminders';
import { useAutosave } from '../../../lib/useAutosave';
import { cx, formatDate, todayStr } from '../../../lib/utils';
import { LevelTag, LongField, ReminderCard, ShortField } from './common';

// ---------------------------------------------------------------------------
// My plan (private; never included in the project document)
// ---------------------------------------------------------------------------

export interface ResearchPlan {
  id: 'researchPlan';
  now?: string;
  goalWhere?: string;
  goalBy?: string;
  slowDown?: string;
  resources?: string;
  why?: string;
  nextWin?: string;
  nextWinDate?: string;
  answers: (string | undefined)[];
  /** chosen by hand when two letters tie */
  tieBreak?: string;
  minutesDay?: string;
  hoursWeek?: string;
  goal12?: string;
  reviewDate?: string;
  updatedAt: string;
}

const QUIZ: { q: string; a: [string, string, string, string] }[] = [
  { q: 'When I sit down to work on research, what usually gets in the way first?', a: ['I’m not sure exactly what to do next', 'I’m tired or short of time', 'I doubt my work is good enough', 'I have no one to check with'] },
  { q: 'My research ideas mostly…', a: ['stay in my head, never written as steps', 'get pushed aside by clinical work', 'feel too small or not original enough', 'stall because I need a supervisor or access to data'] },
  { q: 'What would help most this month?', a: ['A clear checklist', 'Short, protected blocks of time', 'A first small win to prove I can', 'One person to give me feedback'] },
  { q: 'When a project stalls, it’s usually because…', a: ['the next step was vague', 'I ran out of energy', 'I worried about getting it wrong', 'I was waiting on someone'] },
  { q: 'I’d feel more in control if…', a: ['my goals were written down in small steps', 'I had a routine that fits my shifts', 'I trusted research is a skill I can learn', 'I were part of a team or community'] },
];
const LETTERS = ['A', 'B', 'C', 'D'] as const;
export const CONSTRAINTS: Record<string, { name: string; advice: string; line: string }> = {
  A: { name: 'Clarity', advice: 'Turn ideas into written goals and small steps, and work from checklists.', line: 'Clarity first: just the one written step below.' },
  B: { name: 'Time and energy', advice: 'Use 20–30 minute blocks, pick one high-impact task a day, and keep easier tasks for tired days.', line: 'One 20-minute block on this is enough today.' },
  C: { name: 'Confidence', advice: 'Treat research as a skill you can learn, and collect small wins as you go.', line: 'Every small step here is a win worth counting.' },
  D: { name: 'Support', advice: 'Ask one person for feedback, or join a team or community.', line: 'Think of one person you could show this step to.' },
};

/** The most common letter, or null on a tie (unless a tie-break was chosen). */
export function constraintOf(plan?: Pick<ResearchPlan, 'answers' | 'tieBreak'> | null): { letter: string | null; tied: string[] } {
  const counts = LETTERS.map((l) => (plan?.answers ?? []).filter((a) => a === l).length);
  const max = Math.max(...counts);
  if (!max) return { letter: null, tied: [] };
  const top = LETTERS.filter((_, i) => counts[i] === max);
  if (top.length === 1) return { letter: top[0], tied: [] };
  return { letter: plan?.tieBreak && top.includes(plan.tieBreak as never) ? plan.tieBreak : null, tied: [...top] };
}

export const usePlan = () => useLiveQuery(() => getMeta<ResearchPlan | null>('researchPlan', null), []);

const emptyPlan = (): ResearchPlan => ({ id: 'researchPlan', answers: [], updatedAt: new Date(0).toISOString() });

export function MyPlan() {
  const stored = usePlan();
  const rulesStored = useLiveQuery(() => getMeta<string[]>('researchRules', DEFAULT_RULES), []);
  const { value: plan, change, state } = useAutosave<ResearchPlan>({
    stored: stored === undefined ? undefined : (stored ?? emptyPlan()),
    rescueKey: 'dermpath.researchPlan',
    pick: (v) => v,
    save: (v, _c, updatedAt) => setMeta('researchPlan', { ...v, updatedAt }),
  });
  const [rules, setRules] = useState<string | null>(null);
  useEffect(() => {
    if (rulesStored && rules === null) setRules(rulesStored.join('\n'));
  }, [rulesStored, rules]);
  if (!plan) return null;
  const { letter, tied } = constraintOf(plan);
  const set = <K extends keyof ResearchPlan>(k: K) => (v: ResearchPlan[K]) => change({ [k]: v } as Partial<ResearchPlan>);
  const answer = (qi: number, l: string) => change((p) => ({ answers: Object.assign([...p.answers], { [qi]: l }) }));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <p className="muted flex-1 text-sm">Optional and private: saved with your other data, never added to project documents or prompts.</p>
        <SaveStatus state={state} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{remindersFor('plan').filter((r) => ['B11', 'B7'].includes(r.id)).map((r) => <ReminderCard key={r.id} r={r} compact />)}</div>

      <section className="card space-y-4 p-4 sm:p-6">
        <h2 className="h2">Five questions</h2>
        <LongField label="Where am I now?" value={plan.now} onChange={set('now')} rows={2} />
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <LongField label="Where do I want to go?" value={plan.goalWhere} onChange={set('goalWhere')} rows={2} />
          <ShortField label="By when" type="date" value={plan.goalBy} onChange={set('goalBy')} />
        </div>
        <LongField label="What could slow me down?" value={plan.slowDown} onChange={set('slowDown')} rows={2} />
        <LongField label="What can I do and use?" value={plan.resources} onChange={set('resources')} rows={2} hint="People, data, time, skills, tools you already have." />
        <LongField label="Why does it matter to me?" value={plan.why} onChange={set('why')} rows={2} />
        <ReminderCard r={REMINDERS.find((r) => r.id === 'B8')!} compact />
      </section>

      <section className="card space-y-4 p-4 sm:p-6">
        <h2 className="h2">My next win</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <ShortField label="Next win" value={plan.nextWin} onChange={set('nextWin')} placeholder="e.g. Finish the narrow PubMed search" />
          <ShortField label="Date" type="date" value={plan.nextWinDate} onChange={set('nextWinDate')} />
        </div>
        <ReminderCard r={REMINDERS.find((r) => r.id === 'B6')!} compact />
      </section>

      <section className="card space-y-4 p-4 sm:p-6">
        <h2 className="h2">Main constraint</h2>
        <p className="muted text-sm">Five quick questions. Pick the answer closest to you.</p>
        <ol className="space-y-4">
          {QUIZ.map((q, qi) => (
            <li key={qi}>
              <div className="mb-2 text-sm font-medium">{qi + 1}. {q.q}</div>
              <div className="grid gap-1.5 sm:grid-cols-2" role="radiogroup" aria-label={`Question ${qi + 1}`}>
                {q.a.map((a, ai) => (
                  <button key={ai} role="radio" aria-checked={plan.answers[qi] === LETTERS[ai]} onClick={() => answer(qi, LETTERS[ai])} className={cx('flex min-h-[44px] items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm', plan.answers[qi] === LETTERS[ai] ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40' : 'border-slate-200 dark:border-slate-800')}>
                    <b>{LETTERS[ai]}</b> {a}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        {letter ? (
          <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm dark:bg-brand-950/40">
            <b>{letter} — {CONSTRAINTS[letter].name}.</b> {CONSTRAINTS[letter].advice}
          </div>
        ) : tied.length ? (
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
            It’s a tie. Which feels most true?
            <div className="mt-2 flex flex-wrap gap-2">{tied.map((l) => <button key={l} className="btn-secondary min-h-[44px]" onClick={() => change({ tieBreak: l })}>{l} — {CONSTRAINTS[l].name}</button>)}</div>
          </div>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-2">{remindersFor('plan').filter((r) => ['B5', 'B9'].includes(r.id)).map((r) => <ReminderCard key={r.id} r={r} compact />)}</div>
      </section>

      <section className="card space-y-4 p-4 sm:p-6">
        <h2 className="h2">Time and direction</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <ShortField label="Minutes I can protect a day" type="number" value={plan.minutesDay} onChange={set('minutesDay')} />
          <ShortField label="…or hours a week" type="number" value={plan.hoursWeek} onChange={set('hoursWeek')} />
        </div>
        <LongField label="My 6–12 month goal" value={plan.goal12} onChange={set('goal12')} rows={2} />
        <ShortField label="Review my plan on" type="date" value={plan.reviewDate} onChange={set('reviewDate')} className="sm:w-60" />
        <ReminderCard r={REMINDERS.find((r) => r.id === 'B10')!} compact />
      </section>

      <section className="card space-y-3 p-4 sm:p-6">
        <h2 className="h2">My standing rules for AI</h2>
        <p className="muted text-sm">Added to the end of every prompt. One rule per line. The spelling rule (British, or American per project) is added automatically.</p>
        <textarea className="input min-h-[10rem] text-sm" aria-label="Standing rules" value={rules ?? ''} onChange={(e) => setRules(e.target.value)} onBlur={() => rules !== null && void setMeta('researchRules', rules.split('\n').map((r) => r.trim()).filter(Boolean))} />
        <div className="flex gap-2">
          <button className="btn-secondary min-h-[44px]" onClick={async () => { await setMeta('researchRules', (rules ?? '').split('\n').map((r) => r.trim()).filter(Boolean)); toast('Rules saved'); }}>Save rules</button>
          <button className="btn-ghost min-h-[44px]" onClick={async () => { setRules(DEFAULT_RULES.join('\n')); await setMeta('researchRules', DEFAULT_RULES); toast('Rules reset'); }}>Reset to default</button>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reminders tab
// ---------------------------------------------------------------------------

const placeLabel = (p: ReminderPlace) => (typeof p === 'number' ? `${p}. ${stageName(p)}` : p === 'all' ? 'Every stage' : p === 'ai' ? 'Every AI or copy action' : p === 'plan' ? 'My plan' : 'Reminders');

function whereText(r: Reminder) {
  const stages = r.places.filter((x) => typeof x === 'number') as number[];
  const others = r.places.filter((x) => typeof x !== 'number');
  const parts = [...(stages.length === 8 ? [] : stages.map(placeLabel)), ...others.map(placeLabel)];
  return parts.join(' · ');
}

export function RemindersTab() {
  const groups: [string, Reminder[]][] = [
    ['Safety and integrity', REMINDERS.filter((r) => r.level === 'red' && !r.addition)],
    ['Check before you trust it', REMINDERS.filter((r) => r.level === 'amber' && !r.addition)],
    ['Working habits', REMINDERS.filter((r) => r.level === 'blue' && !r.addition)],
    ['Derm Path additions (not from the booklets)', REMINDERS.filter((r) => r.addition)],
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 text-xs">
        {(Object.keys(LEVELS) as Reminder['level'][]).map((l) => (
          <span key={l} className="flex items-center gap-1.5"><LevelTag level={l} /> {LEVELS[l].meaning}</span>
        ))}
      </div>
      <p className="muted text-sm">From <i>Claude for Researchers</i> (“Guide”) and <i>Research Crash Course Workbook</i> (“Workbook”) by Dr Simona Ippoliti, in Derm Path’s own words. Page numbers are the printed ones.</p>
      {groups.map(([title, list]) => (
        <section key={title}>
          <h2 className="h2 mb-3">{title}</h2>
          <ul className="space-y-2">
            {list.map((r) => (
              <li key={r.id}>
                <ReminderCard r={r} />
                <div className="muted mt-1 px-1 text-xs">Shown in: {whereText(r)}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Projects tab
// ---------------------------------------------------------------------------

/** One small step for a 20-minute block, from the project's current stage. */
function smallStep(p: ResearchProject): string {
  const steps: Record<number, string[]> = {
    1: ['Write down three ideas with one line on why each is feasible.', 'Fill in your role, field and setting, then copy the brainstorm prompt.'],
    2: ['Run the broad search in PubMed and log the number of results.', 'Tighten the narrow search and note what it misses.'],
    3: ['Screen the next 50 titles and abstracts.', 'Read one scaffold paper in full and note its key finding and limitation.'],
    4: ['Write the question in one sentence and name one primary outcome.'],
    5: ['Choose the design and generate the skeleton.', 'Check the word targets against your target journal’s limits.'],
    6: ['Add five variables tied to your primary outcome.', 'Sketch the study flow from eligible to analysed.'],
    7: ['Confirm two items on the anonymisation checklist.'],
    8: ['Draft the next section’s first paragraph from your outline.', 'Replace two [Reference] placeholders with papers you have read.'],
  };
  const list = steps[p.stage] ?? steps[1];
  return list[new Date().getDate() % list.length];
}

const STATUS_FILTERS: ('All' | ResearchStatus)[] = ['All', 'Active', 'Paused', 'Submitted', 'Published', 'Stopped'];

export function ProjectsTab() {
  const projects = useLiveQuery(() => db.researchProjects.orderBy('updatedAt').reverse().toArray(), []);
  const ids = useMemo(() => (projects ?? []).map((p) => p.id), [projects]);
  const tasks = useLiveQuery(() => (ids.length ? db.protocolTasks.where('protocolId').anyOf(ids).toArray() : []), [ids]) ?? [];
  const checks = useLiveQuery(() => (ids.length ? db.researchChecks.where('projectId').anyOf(ids).toArray() : []), [ids]) ?? [];
  const plan = usePlan();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>('All');
  const [creating, setCreating] = useState(false);
  const [tip, setTip] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => void fixDuplicateCodes(), []);
  if (!projects) return null;

  const today = todayStr();
  const active = projects.find((p) => p.status === 'Active');
  const { letter } = constraintOf(plan);
  const confirmedFor = (id: string) => new Set(checks.filter((c) => c.projectId === id).map((c) => c.checkId));
  const shown = projects.filter((p) => (status === 'All' || p.status === status) && (!q.trim() || `${p.title} ${p.code} ${p.question ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <div className="space-y-6">
      {active && (
        <section className="rounded-[1.5rem] bg-slate-900 p-5 text-slate-50 shadow-lift dark:ring-1 dark:ring-slate-800 sm:p-7" aria-label="Do this next">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-200">Do this next</div>
          <p className="mt-2 font-display text-2xl leading-snug">{active.nextAction?.trim() || `Continue stage ${active.stage}: ${stageName(active.stage)}`}</p>
          <p className="mt-1 text-sm text-slate-300">{active.title} · stage {active.stage} of 8</p>
          {letter && <p className="mt-2 text-sm text-brand-100">{CONSTRAINTS[letter].line}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to={`/research/p/${active.id}?stage=${active.stage}`} className="btn min-h-[44px] bg-slate-50 px-6 text-slate-900 hover:bg-white">Open</Link>
            <button className="btn min-h-[44px] border border-slate-600 px-4 text-slate-100 hover:bg-slate-800" onClick={() => setTip(tip ? null : smallStep(active))}>20-minute task</button>
          </div>
          {tip && (
            <div className="mt-3 rounded-xl bg-slate-800 px-4 py-3 text-sm">
              {tip}
              <button className="ml-2 underline" onClick={async () => { await db.researchProjects.update(active.id, { nextAction: tip, updatedAt: new Date().toISOString() }); setTip(null); toast('Set as next action'); }}>Set as next action</button>
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input className="input w-full min-w-0 sm:w-auto sm:flex-1 sm:max-w-xs" type="search" aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto flex-1 sm:flex-none" aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          {STATUS_FILTERS.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn-primary min-h-[44px] sm:ml-auto" onClick={() => setCreating(true)}>+ New project</button>
      </div>

      {shown.length === 0 ? (
        <Empty title={projects.length ? 'No projects match' : 'No research projects yet'}>{projects.length ? 'Try another search or filter.' : 'Start with just a working title. The eight stages take it from idea to finished draft.'}</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map((p) => {
            const overdue = tasks.filter((t) => t.protocolId === p.id && !t.done && t.due && t.due < today).length;
            const open = openGates(p, confirmedFor(p.id)).length;
            return (
              <li key={p.id}>
                <Link to={`/research/p/${p.id}?stage=${p.stage}`} className="card block h-full p-4 transition-shadow hover:shadow-lift sm:p-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-brand-700 dark:text-brand-300">{p.code}</span>
                    <span className="muted">{p.status}</span>
                  </div>
                  <div className="mt-1 break-words font-display text-lg leading-snug text-slate-900 dark:text-white">{p.title}</div>
                  <div className="muted mt-0.5 text-sm">{designById(p.design)?.name ?? 'Design not chosen'}</div>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="flex flex-1 gap-0.5" aria-hidden>
                      {STAGES.map((s) => <span key={s.n} className={cx('h-1.5 flex-1 rounded-full', s.n <= p.stage ? 'bg-brand-500' : 'bg-slate-200 dark:bg-slate-800')} />)}
                    </div>
                    <span className="shrink-0 text-xs tabular-nums">{p.stage} of 8</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    <span>{stageName(p.stage)}</span>
                    {p.targetDate && <span className={cx(p.targetDate < today ? 'font-semibold text-rose-600' : 'muted')}>Target {formatDate(p.targetDate)}</span>}
                    {overdue > 0 && <span className="font-semibold text-rose-600">{overdue} overdue task{overdue === 1 ? '' : 's'}</span>}
                    {open > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300">{open} open check{open === 1 ? '' : 's'}</span>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {creating && (
        <NewProject
          onClose={() => setCreating(false)}
          onCreate={async (title) => {
            const p = await createProject(title);
            toast(`Created ${p.code}`);
            navigate(`/research/p/${p.id}?stage=1`);
          }}
        />
      )}
    </div>
  );
}

function NewProject({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string) => void }) {
  const [title, setTitle] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      title="New research project"
      footer={
        <>
          <button className="btn-secondary min-h-[44px]" onClick={onClose}>Cancel</button>
          <button className="btn-primary min-h-[44px]" disabled={!title.trim()} onClick={() => onCreate(title)}>Create</button>
        </>
      }
    >
      <Field label="Working title" hint="Just a working title — everything else comes later.">
        <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && title.trim() && onCreate(title)} />
      </Field>
    </Modal>
  );
}
