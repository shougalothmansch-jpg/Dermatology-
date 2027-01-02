import { useLiveQuery } from 'dexie-react-hooks';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import type { ResearchProject, ResearchStatus } from '../../db/types';
import { ConfirmDialog, Empty, Modal, SaveStatus } from '../../components/ui';
import { toast } from '../../components/Toast';
import { ANON_CHECKLIST, deleteProject, openGates, projectContents, STAGES } from '../../lib/research';
import { projectDocument } from '../../lib/researchPrompts';
import { useAutosave } from '../../lib/useAutosave';
import { copyText, cx, downloadFile, slugify } from '../../lib/utils';
import TaskTracker from './TaskTracker';
import { CheckList, OutputsList, ShortField, StageWarnings, useConfirmed, useShareGuard } from './workspace/common';
import { Stage1, Stage2, Stage3, Stage4, Stage5, Stage6, Stage7, type StageProps } from './workspace/Stages';
import DraftStage from './workspace/DraftStage';

const STATUSES: ResearchStatus[] = ['Active', 'Paused', 'Submitted', 'Published', 'Stopped'];
const STAGE_VIEWS: Record<number, (p: StageProps) => JSX.Element | null> = { 1: Stage1, 2: Stage2, 3: Stage3, 4: Stage4, 5: Stage5, 6: Stage6, 7: Stage7, 8: DraftStage };

export default function ProjectPage() {
  const { projectId = '' } = useParams();
  const stored = useLiveQuery(() => db.researchProjects.get(projectId).then((p) => p ?? null), [projectId]);
  const { value: p, change, state } = useAutosave<ResearchProject>({
    stored,
    rescueKey: `dermpath.researchProject.${projectId}`,
    pick: (x) => x,
    save: (x, changed, updatedAt) => db.researchProjects.update(x.id, { ...Object.fromEntries(changed.map((k) => [k, x[k]])), updatedAt }),
  });
  const confirmed = useConfirmed(projectId);
  const [params, setParams] = useSearchParams();
  const [docOpen, setDocOpen] = useState(false);
  const [deleting, setDeleting] = useState<Awaited<ReturnType<typeof projectContents>> | null>(null);
  const [leaving, setLeaving] = useState<{ to: number; open: { id: string; text: string }[] } | null>(null);
  const navigate = useNavigate();

  if (stored === undefined) return null;
  if (stored === null || !p)
    return stored === null ? (
      <Empty title="Project not found">
        <Link to="/research" className="text-brand-600 underline">Back to Research</Link>
      </Empty>
    ) : null;

  const viewing = Math.min(8, Math.max(1, Number(params.get('stage')) || p.stage));
  const stage = STAGES[viewing - 1];
  const go = (n: number) => {
    setParams({ stage: String(n) }, { replace: true });
    window.scrollTo({ top: 0 });
  };
  /** Move on: warn about unfinished checks, never lock out. */
  const next = () => {
    const open = stage.gates.filter((g) => !confirmed.has(g.id));
    if (open.length) setLeaving({ to: viewing + 1, open });
    else advance(viewing + 1);
  };
  const advance = (to: number) => {
    if (to > p.stage) change({ stage: to });
    go(to);
  };
  const View = STAGE_VIEWS[viewing];
  const anonDone = ANON_CHECKLIST.every((c) => confirmed.has(c.id));
  const gates = viewing === 7 && !anonDone ? stage.gates.map((g) => ({ ...g, text: `${g.text} (finish the checklist above first)` })) : stage.gates;

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link to="/research" className="btn-ghost min-h-[44px] px-2">← Research</Link>
        <span className="font-mono text-xs font-semibold text-brand-700 dark:text-brand-300">{p.code}</span>
        <div className="ml-auto flex items-center gap-2">
          <SaveStatus state={state} />
          <button className="btn-secondary min-h-[44px]" onClick={() => setDocOpen(true)}>Project document</button>
        </div>
      </div>
      <TitleField value={p.title} onChange={(v) => change({ title: v })} />
      <details className="mb-5">
        <summary className="muted min-h-[36px] cursor-pointer text-sm">Project details · {p.status}{p.targetDate ? ` · target ${p.targetDate}` : ''}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ShortField label="Next action" value={p.nextAction} onChange={(v) => change({ nextAction: v })} placeholder="e.g. Run the narrow search and log results" className="sm:col-span-2" />
          <label className="block">
            <span className="label">Status</span>
            <select className="input" value={p.status} onChange={(e) => change({ status: e.target.value as ResearchStatus })}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <ShortField label="Target date" type="date" value={p.targetDate} onChange={(v) => change({ targetDate: v || undefined })} />
          <ConferencePick value={p.conferenceId} onChange={(v) => change({ conferenceId: v })} />
          <ProtocolPick value={p.protocolId} onChange={(v) => change({ protocolId: v })} />
          <label className="flex min-h-[44px] items-center gap-3 text-sm sm:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!p.american} onChange={(e) => change({ american: e.target.checked })} />
            American spelling in prompts (for journals that want it; British otherwise)
          </label>
          <button className="btn-ghost min-h-[44px] justify-self-start text-rose-600" onClick={async () => setDeleting(await projectContents(p.id))}>Delete project</button>
        </div>
      </details>

      {/* stepper: pills on larger screens, a compact picker on a phone */}
      <nav aria-label="Stages" className="mb-5">
        <label className="block sm:hidden">
          <span className="sr-only">Stage</span>
          <select className="input font-medium" value={viewing} onChange={(e) => go(Number(e.target.value))}>
            {STAGES.map((s) => (
              <option key={s.n} value={s.n}>
                {s.n}. {s.name}{s.n === p.stage ? ' (current)' : ''}{s.gates.every((g) => confirmed.has(g.id)) ? ' ✓' : ''}
              </option>
            ))}
          </select>
        </label>
        <ol className="hidden grid-cols-4 gap-1.5 sm:grid lg:grid-cols-8">
          {STAGES.map((s) => {
            const done = s.gates.every((g) => confirmed.has(g.id));
            return (
              <li key={s.n}>
                <button
                  aria-current={viewing === s.n ? 'step' : undefined}
                  onClick={() => go(s.n)}
                  className={cx(
                    'flex min-h-[52px] w-full flex-col items-start rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors',
                    viewing === s.n ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40' : 'border-slate-200 hover:border-slate-300 dark:border-slate-800',
                  )}
                >
                  <span className="flex items-center gap-1 font-semibold">
                    {s.n}
                    {done && <span className="text-emerald-600 dark:text-emerald-400" aria-label="checks done">✓</span>}
                    {s.n === p.stage && <span className="rounded bg-brand-600 px-1 text-[10px] text-white dark:bg-brand-400 dark:text-slate-950">now</span>}
                  </span>
                  <span className="leading-tight">{s.name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="card space-y-6 p-4 sm:p-6">
        <header>
          <div className="eyebrow mb-1">Stage {stage.n} of 8</div>
          <h2 className="h2 text-2xl">{stage.name}</h2>
          <p className="mt-1 text-[15px]">{stage.goal}</p>
        </header>
        <StageWarnings stage={viewing} />
        <View p={p} change={change} confirmed={confirmed} />
        <OutputsList projectId={p.id} stage={viewing} />
        <CheckList projectId={p.id} title="Before you move on" items={viewing === 7 && !anonDone ? [] : gates} confirmed={confirmed} />
        {viewing === 7 && !anonDone && <p className="muted text-sm">Confirm every checklist item above to finish this stage.</p>}
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          {viewing > 1 && <button className="btn-ghost min-h-[44px]" onClick={() => go(viewing - 1)}>← {STAGES[viewing - 2].name}</button>}
          {viewing < 8 && <button className="btn-primary ml-auto min-h-[44px]" onClick={next}>Next: {STAGES[viewing].name} →</button>}
        </div>
      </div>

      <div className="mt-6">
        {/* project tasks reuse protocolTasks: protocolId holds the research project's id */}
        <TaskTracker protocolId={p.id} />
      </div>

      {docOpen && <DocumentModal project={p} confirmed={confirmed} onClose={() => setDocOpen(false)} />}
      <ConfirmDialog
        open={!!leaving}
        title="Some checks aren’t done"
        danger={false}
        confirmLabel="Go on anyway"
        message={
          <>
            <p className="mb-2">You can come back to these, but they matter:</p>
            <ul className="list-disc space-y-1 pl-5">{leaving?.open.map((g) => <li key={g.id}>{g.text}</li>)}</ul>
          </>
        }
        onClose={() => setLeaving(null)}
        onConfirm={() => leaving && advance(leaving.to)}
      />
      <ConfirmDialog
        open={!!deleting}
        title="Delete this project?"
        message={
          deleting && (
            <>
              <p className="mb-2">This permanently removes <b>{p.title}</b> and:</p>
              <ul className="list-disc pl-5">
                {(
                  [
                    ['papers', 'paper'],
                    ['searches', 'search'],
                    ['sections', 'section'],
                    ['variables', 'variable'],
                    ['outputs', 'saved output or idea'],
                    ['checks', 'confirmed check'],
                    ['tasks', 'task'],
                    ['interview', 'interview prep answer'],
                  ] as const
                ).map(([k, w]) => (
                  <li key={k}>{deleting[k]} {w}{deleting[k] === 1 ? '' : 's'}</li>
                ))}
              </ul>
              {p.protocolId && <p className="mt-2">The linked protocol {p.protocolId} is kept.</p>}
            </>
          )
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await deleteProject(p.id);
          toast('Project deleted');
          navigate('/research');
        }}
      />
    </div>
  );
}

/** The working title: wraps onto as many lines as it needs (no cut-off on a phone). */
function TitleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  });
  return (
    <textarea
      ref={ref}
      rows={1}
      className="mb-1 block w-full min-w-0 resize-none overflow-hidden border-0 bg-transparent p-0 font-display text-[1.7rem] leading-tight text-slate-900 focus:outline-none focus:ring-0 dark:text-white sm:text-[2.2rem]"
      aria-label="Working title"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
    />
  );
}

function ConferencePick({ value, onChange }: { value?: string; onChange: (v?: string) => void }) {
  const list = useLiveQuery(() => db.conferences.orderBy('startDate').toArray(), []) ?? [];
  return (
    <label className="block">
      <span className="label">Conference (optional)</span>
      <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">None</option>
        {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}

function ProtocolPick({ value, onChange }: { value?: string; onChange: (v?: string) => void }) {
  const list = useLiveQuery(() => db.protocols.toArray(), []) ?? [];
  return (
    <label className="block">
      <span className="label">Linked PROSPERO protocol (optional)</span>
      <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">None</option>
        {list.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}
      </select>
    </label>
  );
}

function DocumentModal({ project, confirmed, onClose }: { project: ResearchProject; confirmed: Set<string>; onClose: () => void }) {
  const [short, setShort] = useState(false);
  const { guard, dialog } = useShareGuard();
  const bundle = useLiveQuery(async () => {
    const by = <T,>(t: string) => db.table<T>(t).where('projectId').equals(project.id).toArray();
    const tasks = await db.protocolTasks.where('protocolId').equals(project.id).toArray();
    return {
      project,
      papers: await by<never>('researchPapers'),
      searches: await by<never>('researchSearches'),
      sections: await by<never>('researchSections'),
      variables: await by<never>('researchVariables'),
      outputs: await by<never>('researchOutputs'),
      tasks,
      openChecks: openGates(project, confirmed),
    };
  }, [project, confirmed]);
  const text = bundle ? projectDocument(bundle, short) : '';
  const file = `${project.code}-${slugify(project.title) || 'project'}${short ? '-short' : ''}.md`;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Project document"
      footer={
        <>
          <button className="btn-secondary min-h-[44px]" disabled={!text} onClick={() => guard(project.id, text, (t) => void downloadFile(file, t, 'text/markdown'), 'Save .md')}>Save .md</button>
          <button className="btn-primary min-h-[44px]" disabled={!text} onClick={() => guard(project.id, text, async (t) => toast((await copyText(t)) ? 'Copied — paste it into a new chat' : 'Copy failed'), 'Copy')}>Copy</button>
        </>
      }
    >
      <p className="muted mb-3 text-sm">One clean file to paste into a new chat or another AI tool and carry on. It starts with “Where I am up to”. My plan is never included. AI content you haven’t checked is labelled.</p>
      <div className="mb-3 inline-flex gap-1 rounded-full border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900" role="radiogroup" aria-label="Length">
        {[
          [false, 'Full'],
          [true, 'Short (saves usage)'],
        ].map(([v, l]) => (
          <button key={String(v)} role="radio" aria-checked={short === v} className={cx('min-h-[36px] rounded-full px-4 text-sm', short === v ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-500')} onClick={() => setShort(v as boolean)}>
            {l as string}
          </button>
        ))}
      </div>
      <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 font-mono text-[12px] leading-relaxed dark:bg-slate-800/50">{text}</pre>
      {dialog}
    </Modal>
  );
}
