import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../../db/db';
import type { ResearchSection, SectionStatus } from '../../../db/types';
import { toast } from '../../../components/Toast';
import { countPlaceholders, finalBlockers, FINAL_CHECKS, SECTION_STATUSES } from '../../../lib/research';
import { buildPrompt } from '../../../lib/researchPrompts';
import { countWords, cx, nowIso, uid } from '../../../lib/utils';
import MicButton from '../../../components/MicButton';
import { useRecord } from './common';
import PromptPanel, { useRules } from './PromptPanel';
import { moveSection, type StageProps } from './Stages';

const STATUS_STYLE: Record<SectionStatus, string> = {
  'Not started': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  Drafting: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-100',
  'AI draft, unchecked': 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
  'Checked against my results': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-100',
  Final: 'bg-emerald-700 text-white',
};

export function StatusTag({ status }: { status: SectionStatus }) {
  return <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLE[status])}>{status}</span>;
}

function SectionEditor({ row, p }: { row: ResearchSection; p: StageProps['p'] }) {
  const rules = useRules();
  const { value: s, change, state } = useRecord('researchSections', row);
  const [undo, setUndo] = useState<{ draft: string; status: SectionStatus } | null>(null);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  if (!s) return null;
  const words = countWords(s.draft ?? '');
  const refs = countPlaceholders(s.draft);

  const setStatus = (next: SectionStatus) => {
    if (next === 'Final') {
      const why = finalBlockers(s, false);
      if (why.length) {
        setBlocked(why);
        return;
      }
    }
    setBlocked(null);
    change({ status: next });
  };
  const useAi = (text: string, mode: 'insert' | 'replace') => {
    setUndo({ draft: s.draft ?? '', status: s.status });
    const draft = mode === 'replace' ? text : `${s.draft ?? ''}${s.draft ? '\n\n' : ''}${text}`;
    change({ draft, status: 'AI draft, unchecked', checks: [] });
    toast(mode === 'replace' ? 'Draft replaced — marked unchecked' : 'Inserted — marked unchecked');
  };
  const toggleCheck = (id: string) => change((x) => ({ checks: x.checks.includes(id) ? x.checks.filter((c) => c !== id) : [...x.checks, id] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-xl">{s.name}</h3>
        <span className="muted text-xs">{state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Unsaved'}</span>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="muted">Status</span>
          <select className="input w-auto" aria-label="Section status" value={s.status} onChange={(e) => setStatus(e.target.value as SectionStatus)}>
            {SECTION_STATUSES.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
      </div>
      {blocked && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
          <b>⛔ Not ready to be Final:</b>
          <ul className="mt-1 list-disc pl-5">{blocked.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {undo && (
        <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">
          <span className="flex-1">Claude’s text was added to the draft.</span>
          <button className="btn-secondary btn-sm min-h-[36px]" onClick={() => { change({ draft: undo.draft, status: undo.status }); setUndo(null); }}>Undo</button>
          <button className="btn-ghost btn-sm min-h-[36px]" onClick={() => setUndo(null)}>Keep</button>
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        <label className="block">
          <span className="label">Outline</span>
          <textarea className="input min-h-[10rem] font-mono text-[13px] lg:min-h-[22rem]" value={s.outline ?? ''} onChange={(e) => change({ outline: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">My model example</span>
          <textarea className="input min-h-[10rem] text-[13px] lg:min-h-[22rem]" placeholder="A short passage from a paper you have read whose structure you like" value={s.model ?? ''} onChange={(e) => change({ model: e.target.value })} />
        </label>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label mb-0" htmlFor={`draft-${s.id}`}>Draft</label>
            <MicButton onText={(t) => change((x) => ({ draft: `${x.draft ?? ''}${x.draft && !/\s$/.test(x.draft) ? ' ' : ''}${t}`, status: x.status === 'Not started' ? 'Drafting' : x.status }))} />
          </div>
          <textarea
            id={`draft-${s.id}`}
            className="input min-h-[14rem] text-[15px] leading-relaxed lg:min-h-[22rem]"
            value={s.draft ?? ''}
            onChange={(e) => change((x) => ({ draft: e.target.value, status: x.status === 'Not started' ? 'Drafting' : x.status }))}
          />
          <div className="mt-1 flex flex-wrap gap-3 text-xs" aria-live="polite">
            <span className={cx('tabular-nums', s.wordTarget && words > s.wordTarget * 1.1 ? 'font-semibold text-amber-700 dark:text-amber-300' : 'muted')}>
              {words}{s.wordTarget ? ` / ~${s.wordTarget}` : ''} words
            </span>
            <span className={cx(refs ? 'font-semibold text-rose-700 dark:text-rose-300' : 'muted')}>{refs} [Reference] placeholder{refs === 1 ? '' : 's'}</span>
          </div>
        </div>
      </div>
      {s.status === 'AI draft, unchecked' && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">⚠ This draft has AI text you haven’t checked. Check each line against your results, then set the status to “Checked against my results”.</p>
      )}
      <section aria-label="Before Final">
        <h4 className="label">Before this section is Final</h4>
        <ul className="space-y-1.5">
          {FINAL_CHECKS.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-[44px] items-start gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={s.checks.includes(c.id)} onChange={() => toggleCheck(c.id)} />
                <span>{c.text}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>
      <PromptPanel projectId={p.id} stage={8} title={`Adapt the ${s.name} section`} prompt={buildPrompt('section', p, rules, s)} onUse={useAi} />
    </div>
  );
}

export default function DraftStage({ p }: StageProps) {
  const sections = useLiveQuery(() => db.researchSections.where('projectId').equals(p.id).toArray(), [p.id]);
  const [openId, setOpenId] = useState<string | null>(null);
  if (!sections) return null;
  const sorted = [...sections].sort((a, b) => a.order - b.order);
  const open = sorted.find((s) => s.id === openId) ?? sorted.find((s) => s.status !== 'Final') ?? sorted[0];
  if (!sorted.length)
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm dark:border-slate-700">
        Build the skeleton in stage 5 first — drafting starts from its sections.
        <div className="mt-3">
          <button className="btn-secondary min-h-[44px]" onClick={() => db.researchSections.add({ id: uid(), projectId: p.id, name: 'Introduction', order: 0, status: 'Not started', checks: [], createdAt: nowIso(), updatedAt: nowIso() })}>Start with one section</button>
        </div>
      </div>
    );
  return (
    <div className="space-y-5">
      <nav aria-label="Sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: 'none' }}>
        {sorted.map((s, i) => (
          <div key={s.id} className={cx('flex shrink-0 items-center rounded-xl border', open?.id === s.id ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40' : 'border-slate-200 dark:border-slate-800')}>
            <button className="flex min-h-[44px] items-center gap-2 px-3 text-sm" aria-current={open?.id === s.id} onClick={() => setOpenId(s.id)}>
              <span className="font-medium">{s.name}</span>
              <StatusTag status={s.status} />
            </button>
            {open?.id === s.id && (
              <span className="flex pr-1">
                <button className="btn-ghost btn-sm min-h-[40px] min-w-[32px] px-1" disabled={i === 0} aria-label={`Move ${s.name} earlier`} onClick={() => void moveSection(sorted, i, -1)}>←</button>
                <button className="btn-ghost btn-sm min-h-[40px] min-w-[32px] px-1" disabled={i === sorted.length - 1} aria-label={`Move ${s.name} later`} onClick={() => void moveSection(sorted, i, 1)}>→</button>
              </span>
            )}
          </div>
        ))}
      </nav>
      {open && <SectionEditor key={open.id} row={open} p={p} />}
    </div>
  );
}
