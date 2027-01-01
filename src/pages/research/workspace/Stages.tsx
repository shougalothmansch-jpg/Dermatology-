import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../../db/db';
import type { ResearchFramework, ResearchPaper, ResearchProject, ResearchSearch, ResearchSection, ResearchVariable, ScreeningStatus } from '../../../db/types';
import { toast } from '../../../components/Toast';
import { ConfirmDialog } from '../../../components/ui';
import { ANON_CHECKLIST, buildSkeleton, DESIGNS, designById, identifierSuggestion, loosen, pubmedUrl, tighten } from '../../../lib/research';
import { buildPrompt } from '../../../lib/researchPrompts';
import { createProtocol } from '../../../lib/protocols';
import { copyText, cx, downloadFile, nowIso, todayStr, uid } from '../../../lib/utils';
import { CheckList, LongField, ShortField, useRecord, useShareGuard } from './common';
import PromptPanel, { useRules } from './PromptPanel';

export interface StageProps {
  p: ResearchProject;
  change: (patch: Partial<ResearchProject> | ((p: ResearchProject) => Partial<ResearchProject>)) => void;
  confirmed: Set<string>;
}

const Group = ({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) => (
  <section className="space-y-3" aria-label={title}>
    <div>
      <h3 className="font-display text-lg">{title}</h3>
      {hint && <p className="muted text-xs">{hint}</p>}
    </div>
    {children}
  </section>
);

// ---------------------------------------------------------------------------
// 1 Brainstorm
// ---------------------------------------------------------------------------

export function Stage1({ p, change, confirmed }: StageProps) {
  const rules = useRules();
  const ideas = useLiveQuery(() => db.researchOutputs.where('projectId').equals(p.id).filter((o) => !!o.idea).toArray(), [p.id]) ?? [];
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [feasibility, setFeasibility] = useState('');
  const validated = confirmed.has('g2');
  const add = async () => {
    if (!title.trim()) return;
    await db.researchOutputs.add({ id: uid(), projectId: p.id, stage: 1, title: title.trim(), text: '', source: 'Me', verified: true, idea: { rationale: rationale.trim(), feasibility: feasibility.trim() }, createdAt: nowIso() });
    setTitle('');
    setRationale('');
    setFeasibility('');
  };
  const choose = async (id: string) => {
    const chosen = ideas.find((i) => i.id === id)!;
    await db.transaction('rw', db.researchOutputs, async () => {
      for (const i of ideas) await db.researchOutputs.update(i.id, { idea: { ...i.idea, chosen: i.id === id } });
    });
    change({ idea: [chosen.title, chosen.idea?.rationale].filter(Boolean).join(' — ') });
    toast('Idea chosen — test it with a PubMed search next');
  };
  return (
    <div className="space-y-6">
      <Group title="About you">
        <div className="grid gap-3 sm:grid-cols-2">
          <ShortField label="Your role" value={p.role} onChange={(v) => change({ role: v })} placeholder="e.g. Dermatology resident, year 2" />
          <ShortField label="Research experience" value={p.experience} onChange={(v) => change({ experience: v })} placeholder="e.g. one case report so far" />
          <ShortField label="Field or interest" value={p.field} onChange={(v) => change({ field: v })} placeholder="e.g. paediatric dermatology" />
          <ShortField label="Setting" value={p.setting} onChange={(v) => change({ setting: v })} placeholder="e.g. university hospital clinic" />
        </div>
      </Group>
      <PromptPanel projectId={p.id} stage={1} title="Brainstorm ideas" prompt={buildPrompt('brainstorm', p, rules)} />
      <Group title="Ideas" hint="One line on why, one on whether you can actually do it. Then choose one.">
        <ul className="space-y-2">
          {ideas.map((i) => (
            <li key={i.id} className={cx('rounded-xl border p-3 text-sm', i.idea?.chosen ? 'border-brand-400 bg-brand-50/60 dark:border-brand-700 dark:bg-brand-950/30' : 'border-slate-200 dark:border-slate-800')}>
              <div className="flex flex-wrap items-start gap-2">
                <span className="min-w-0 flex-1 font-medium">{i.title}</span>
                {i.idea?.chosen ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">{validated ? 'Chosen · searched' : 'Chosen · not validated'}</span>
                ) : (
                  <button className="btn-secondary btn-sm min-h-[36px]" onClick={() => choose(i.id)}>Choose</button>
                )}
                <button className="btn-ghost btn-sm min-h-[36px]" aria-label={`Delete idea ${i.title}`} onClick={() => db.researchOutputs.delete(i.id)}>✕</button>
              </div>
              {i.idea?.rationale && <div className="muted mt-1">Why: {i.idea.rationale}</div>}
              {i.idea?.feasibility && <div className="muted">Feasible? {i.idea.feasibility}</div>}
            </li>
          ))}
        </ul>
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40">
          <ShortField label="New idea" value={title} onChange={setTitle} placeholder="Working title" />
          <div className="grid gap-2 sm:grid-cols-2">
            <ShortField label="Rationale (one line)" value={rationale} onChange={setRationale} />
            <ShortField label="Feasibility (one line)" value={feasibility} onChange={setFeasibility} />
          </div>
          <button className="btn-primary min-h-[44px]" disabled={!title.trim()} onClick={add}>Add idea</button>
        </div>
      </Group>
      {p.idea && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <b>Chosen idea:</b> {p.idea} {!validated && <span className="font-semibold">— not validated until you search PubMed in stage 2.</span>}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2 PubMed search
// ---------------------------------------------------------------------------

function SearchCard({ row, projectId }: { row: ResearchSearch; projectId: string }) {
  const { value: s, change } = useRecord('researchSearches', row);
  const [undo, setUndo] = useState<string | null>(null);
  void projectId;
  if (!s) return null;
  const set = (next: string) => {
    setUndo(s.string);
    change({ string: next });
  };
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="font-medium">{s.kind === 'broad' ? 'Broad search' : 'Narrow search'}</div>
      <LongField label="Search string" mono rows={4} value={s.string} onChange={(v) => change({ string: v })} placeholder={'("vitiligo"[mh] OR vitiligo[tiab]) AND (child*[tiab] OR paediatric[tiab])'} />
      <div className="flex flex-wrap gap-2">
        <a className={cx('btn-primary min-h-[44px]', !s.string.trim() && 'pointer-events-none opacity-50')} href={pubmedUrl(s.string)} target="_blank" rel="noopener noreferrer">Open in PubMed</a>
        <button className="btn-secondary min-h-[44px]" disabled={!s.string.trim()} onClick={async () => toast((await copyText(s.string)) ? 'Search copied' : 'Copy failed')}>Copy</button>
        <button className="btn-ghost min-h-[44px]" disabled={!s.string.trim()} onClick={() => set(tighten(s.string))}>Tighten</button>
        <button className="btn-ghost min-h-[44px]" disabled={!s.string.trim()} onClick={() => set(loosen(s.string))}>Loosen</button>
        {undo !== null && <button className="btn-ghost min-h-[44px]" onClick={() => { change({ string: undo }); setUndo(null); }}>Undo</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ShortField label="What it captures" value={s.captures} onChange={(v) => change({ captures: v })} />
        <ShortField label="What it misses" value={s.misses} onChange={(v) => change({ misses: v })} />
        <ShortField label="Date run" type="date" value={s.dateRun} onChange={(v) => change({ dateRun: v })} />
        <ShortField label="Number of results" type="number" value={s.results} onChange={(v) => change({ results: v })} />
      </div>
      {s.string.trim() && !s.dateRun && (
        <button className="btn-ghost btn-sm min-h-[36px]" onClick={() => change({ dateRun: todayStr() })}>I ran it today</button>
      )}
    </div>
  );
}

export function Stage2({ p }: StageProps) {
  const rules = useRules();
  const searches = useLiveQuery(() => db.researchSearches.where('projectId').equals(p.id).toArray(), [p.id]);
  useEffect(() => {
    if (!searches) return;
    const missing = (['broad', 'narrow'] as const).filter((k) => !searches.some((s) => s.kind === k));
    if (missing.length) void db.researchSearches.bulkAdd(missing.map((kind) => ({ id: uid(), projectId: p.id, kind, string: '', updatedAt: nowIso() })));
  }, [searches, p.id]);
  return (
    <div className="space-y-6">
      <PromptPanel projectId={p.id} stage={2} title="Build PubMed search strings" prompt={buildPrompt('pubmed', p, rules)} />
      {(searches ?? []).sort((a, b) => a.kind.localeCompare(b.kind)).map((s) => <SearchCard key={s.id} row={s} projectId={p.id} />)}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3 Read and find the gap
// ---------------------------------------------------------------------------

const SCREENING: ScreeningStatus[] = ['To screen', 'Included', 'Maybe', 'Excluded'];

function PaperRow({ row }: { row: ResearchPaper }) {
  const { value: x, change } = useRecord('researchPapers', row);
  const [del, setDel] = useState(false);
  if (!x) return null;
  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-800">
      <details>
        <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 break-words font-medium">{x.title || 'Untitled paper'}</span>
          {x.isScaffold && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-900/60 dark:text-brand-100">Scaffold</span>}
          {x.isScaffold && !x.readFullText && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/60 dark:text-rose-100">Not read yet</span>}
          <span className="muted text-xs">{x.screening}</span>
        </summary>
        <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-800">
          <ShortField label="Title" value={x.title} onChange={(v) => change({ title: v })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <ShortField label="Authors" value={x.authors} onChange={(v) => change({ authors: v })} />
            <ShortField label="Journal" value={x.journal} onChange={(v) => change({ journal: v })} />
            <ShortField label="Year" value={x.year} onChange={(v) => change({ year: v })} />
            <ShortField label="PMID" value={x.pmid} onChange={(v) => change({ pmid: v })} />
            <ShortField label="DOI" value={x.doi} onChange={(v) => change({ doi: v })} className="sm:col-span-2" />
          </div>
          <label className="block">
            <span className="label">Screening</span>
            <select className="input" value={x.screening} onChange={(e) => change({ screening: e.target.value as ScreeningStatus })}>
              {SCREENING.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!x.isScaffold} onChange={(e) => change({ isScaffold: e.target.checked })} /> Scaffold paper</label>
            <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!x.readFullText} onChange={(e) => change({ readFullText: e.target.checked })} /> I read the full text</label>
          </div>
          <LongField label="Key finding" value={x.keyFinding} onChange={(v) => change({ keyFinding: v })} rows={2} />
          <LongField label="Limitation" value={x.limitation} onChange={(v) => change({ limitation: v })} rows={2} />
          <LongField label="Gap it leaves" value={x.gapNoted} onChange={(v) => change({ gapNoted: v })} rows={2} />
          {(x.pmid || x.doi) && (
            <div className="flex flex-wrap gap-2 text-sm">
              {x.pmid && <a className="btn-ghost btn-sm min-h-[36px]" href={`https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(x.pmid.trim())}/`} target="_blank" rel="noopener noreferrer">Open in PubMed</a>}
              {x.doi && <a className="btn-ghost btn-sm min-h-[36px]" href={`https://doi.org/${encodeURIComponent(x.doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//, ''))}`} target="_blank" rel="noopener noreferrer">Open DOI</a>}
            </div>
          )}
          <button className="btn-ghost btn-sm min-h-[36px] text-rose-600" onClick={() => setDel(true)}>Remove paper</button>
        </div>
      </details>
      <ConfirmDialog open={del} title="Remove paper?" message={<>Remove “{x.title}” from this project?</>} confirmLabel="Remove" onClose={() => setDel(false)} onConfirm={() => void db.researchPapers.delete(x.id)} />
    </li>
  );
}

const GAP_QUESTIONS = [
  'What is still unanswered?',
  'Has it been answered elsewhere, but not in my country or region?',
  'Has it been studied, but not in the patients I can reach?',
  'Has it only been studied with a weaker method than I could use?',
];

export function Stage3({ p, change }: StageProps) {
  const papers = useLiveQuery(() => db.researchPapers.where('projectId').equals(p.id).toArray(), [p.id]) ?? [];
  const [title, setTitle] = useState('');
  const scaffold = papers.filter((x) => x.isScaffold);
  const unread = scaffold.filter((x) => !x.readFullText);
  const screened = p.screened ?? 0;
  const add = async () => {
    if (!title.trim()) return;
    await db.researchPapers.add({ id: uid(), projectId: p.id, title: title.trim(), screening: 'To screen', createdAt: nowIso(), updatedAt: nowIso() });
    setTitle('');
  };
  return (
    <div className="space-y-6">
      <Group title="Screening" hint="Aim for a few hundred titles and abstracts before you settle on the gap.">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[6rem] font-display text-3xl tabular-nums" aria-live="polite">{screened}</div>
          <span className="muted text-sm">titles and abstracts screened</span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {[1, 10, 50].map((n) => (
              <button key={n} className="btn-secondary min-h-[44px] min-w-[44px]" onClick={() => change((x) => ({ screened: (x.screened ?? 0) + n }))}>+{n}</button>
            ))}
            <input aria-label="Titles screened" type="number" min={0} className="input w-24" value={screened} onChange={(e) => change({ screened: Math.max(0, Number(e.target.value) || 0) })} />
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full bg-brand-500" style={{ width: `${Math.min(100, (screened / 300) * 100)}%` }} /></div>
      </Group>
      <Group title="Papers" hint={`Pick 3–5 scaffold papers and read the most relevant ones in full. Scaffold papers: ${scaffold.length}.`}>
        {unread.length > 0 && <p className="rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-900 dark:bg-rose-950/40 dark:text-rose-100">{unread.length} scaffold paper{unread.length === 1 ? ' is' : 's are'} not read in full yet. Don’t rely on or cite a paper you haven’t read.</p>}
        <ul className="space-y-2">{papers.sort((a, b) => Number(!!b.isScaffold) - Number(!!a.isScaffold) || a.createdAt.localeCompare(b.createdAt)).map((x) => <PaperRow key={x.id} row={x} />)}</ul>
        <div className="flex gap-2">
          <input className="input flex-1" aria-label="New paper title" placeholder="Paper title" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button className="btn-primary min-h-[44px]" disabled={!title.trim()} onClick={add}>Add</button>
        </div>
      </Group>
      <Group title="The gap" hint="Answer in your own words.">
        <ul className="muted list-disc space-y-1 pl-5 text-sm">{GAP_QUESTIONS.map((q) => <li key={q}>{q}</li>)}</ul>
        <LongField label="The gap, in my words" value={p.gap} onChange={(v) => change({ gap: v })} rows={4} />
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4 Aim and PICO
// ---------------------------------------------------------------------------

const FRAMEWORKS: { id: ResearchFramework; hint: string }[] = [
  { id: 'PICO', hint: 'Intervention studies' },
  { id: 'PECO', hint: 'Observational: an exposure instead of an intervention' },
  { id: 'PICOS', hint: 'Adds the study design (e.g. for reviews)' },
];

export function picoParts(p: ResearchProject) {
  return [
    { k: 'p' as const, label: 'Population' },
    { k: 'i' as const, label: p.framework === 'PECO' ? 'Exposure' : 'Intervention' },
    { k: 'c' as const, label: 'Comparison' },
    { k: 'o' as const, label: 'Primary outcome' },
    { k: 'o2' as const, label: 'Secondary outcomes' },
    ...(p.framework === 'PICOS' ? [{ k: 's' as const, label: 'Study design' }] : []),
  ];
}

export function Stage4({ p, change }: StageProps) {
  const rules = useRules();
  const { guard, dialog } = useShareGuard();
  const parts = picoParts(p);
  const table = ['| Part | Detail |', '|---|---|', ...parts.map((x) => `| ${x.label} | ${(p.pico[x.k] ?? '').replace(/\n/g, ' ') || '—'} |`)].join('\n');
  const setPico = (k: keyof ResearchProject['pico'], v: string) => change((x) => ({ pico: { ...x.pico, [k]: v } }));
  return (
    <div className="space-y-6">
      <Group title="Question and aim">
        <LongField label="Research question" value={p.question} onChange={(v) => change({ question: v })} rows={2} />
        <LongField label="Aim (one sentence)" value={p.aim} onChange={(v) => change({ aim: v })} rows={2} />
      </Group>
      <PromptPanel projectId={p.id} stage={4} title="Shape the question (PICO)" prompt={buildPrompt('pico', p, rules)} />
      <Group title="Framework">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Framework">
          {FRAMEWORKS.map((f) => (
            <button key={f.id} role="radio" aria-checked={p.framework === f.id} className={cx('min-h-[44px] rounded-xl border px-4 py-2 text-left text-sm', p.framework === f.id ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40' : 'border-slate-200 dark:border-slate-800')} onClick={() => change({ framework: f.id })}>
              <b>{f.id}</b> <span className="muted text-xs">{f.hint}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {parts.map((x) => (
            <div key={x.k} className={cx('rounded-2xl border p-3', x.k === 'o' ? 'border-brand-300 dark:border-brand-800' : 'border-slate-200 dark:border-slate-800')}>
              <LongField label={x.label} value={p.pico[x.k]} onChange={(v) => setPico(x.k, v)} rows={2} />
            </div>
          ))}
        </div>
        {!p.pico.o?.trim() && <p className="text-sm text-amber-800 dark:text-amber-300">Name one primary outcome before moving on.</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary min-h-[44px]" onClick={() => guard(p.id, table, async (t) => toast((await copyText(t)) ? 'Table copied' : 'Copy failed'), 'Copy table')}>Copy as table</button>
        </div>
      </Group>
      {dialog}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5 Design and skeleton
// ---------------------------------------------------------------------------

function SkeletonRow({ row, first, last, onMove }: { row: ResearchSection; first: boolean; last: boolean; onMove: (d: -1 | 1) => void }) {
  const { value: s, change } = useRecord('researchSections', row);
  const [del, setDel] = useState(false);
  if (!s) return null;
  return (
    <li className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input min-w-0 flex-1 font-medium" aria-label="Section name" value={s.name} onChange={(e) => change({ name: e.target.value })} />
        <label className="flex items-center gap-1 text-xs"><span className="muted">Words</span><input className="input w-20" type="number" aria-label={`${s.name} word target`} value={s.wordTarget ?? ''} onChange={(e) => change({ wordTarget: Number(e.target.value) || undefined })} /></label>
        <button className="btn-ghost btn-sm min-h-[40px] min-w-[40px]" disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${s.name} up`}>↑</button>
        <button className="btn-ghost btn-sm min-h-[40px] min-w-[40px]" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${s.name} down`}>↓</button>
        <button className="btn-ghost btn-sm min-h-[40px] min-w-[40px]" onClick={() => setDel(true)} aria-label={`Remove ${s.name}`}>✕</button>
      </div>
      <textarea className="input font-mono text-[13px]" rows={Math.min(8, Math.max(2, (s.outline ?? '').split('\n').length))} aria-label={`${s.name} outline`} value={s.outline ?? ''} onChange={(e) => change({ outline: e.target.value })} />
      <ConfirmDialog open={del} title="Remove section?" message={<>Remove “{s.name}” with its outline{s.draft ? ' and draft' : ''}?</>} confirmLabel="Remove" onClose={() => setDel(false)} onConfirm={() => void db.researchSections.delete(s.id)} />
    </li>
  );
}

export async function moveSection(list: ResearchSection[], i: number, d: -1 | 1) {
  const sorted = [...list].sort((a, b) => a.order - b.order);
  const j = i + d;
  if (j < 0 || j >= sorted.length) return;
  [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  await db.transaction('rw', db.researchSections, async () => {
    for (const [k, s] of sorted.entries()) if (s.order !== k) await db.researchSections.update(s.id, { order: k, updatedAt: nowIso() });
  });
}

/** Copies project answers into a PROSPERO protocol; an existing one only gets its empty fields filled. */
async function toProspero(p: ResearchProject, searches: ResearchSearch[]): Promise<{ id: string; filled: number; created: boolean }> {
  const fields: Record<string, string> = {
    title: p.title,
    question: p.question ?? '',
    searches: searches.filter((s) => s.string.trim()).map((s) => `${s.kind === 'broad' ? 'Broad' : 'Narrow'} (PubMed): ${s.string.trim()}`).join('\n\n'),
    participants: p.pico.p ?? '',
    intervention: p.pico.i ?? '',
    comparator: p.pico.c ?? '',
    studyTypes: p.pico.s ?? '',
    mainOutcomes: p.pico.o ?? '',
    additionalOutcomes: p.pico.o2 ?? '',
  };
  const existing = p.protocolId ? await db.protocols.get(p.protocolId) : undefined;
  if (!existing) {
    const pr = await createProtocol(p.title, Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim())));
    return { id: pr.id, filled: Object.values(fields).filter((v) => v.trim()).length, created: true };
  }
  const add = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v.trim() && !(existing.fields[k] ?? '').trim()));
  if (Object.keys(add).length) await db.protocols.update(existing.id, { fields: { ...existing.fields, ...add }, updatedAt: nowIso() });
  return { id: existing.id, filled: Object.keys(add).length, created: false };
}

export function Stage5({ p, change }: StageProps) {
  const sections = useLiveQuery(() => db.researchSections.where('projectId').equals(p.id).toArray(), [p.id]) ?? [];
  const searches = useLiveQuery(() => db.researchSearches.where('projectId').equals(p.id).toArray(), [p.id]) ?? [];
  const protocol = useLiveQuery(() => (p.protocolId ? db.protocols.get(p.protocolId) : undefined), [p.protocolId]);
  const d = designById(p.design);
  const sorted = [...sections].sort((a, b) => a.order - b.order);
  const total = sorted.reduce((n, s) => n + (s.wordTarget ?? 0), 0);
  return (
    <div className="space-y-6">
      <Group title="Design">
        <label className="block">
          <span className="label">Study design</span>
          <select className="input" value={p.design ?? ''} onChange={(e) => change({ design: e.target.value || undefined })}>
            <option value="">Choose a design…</option>
            {DESIGNS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {d?.guideline && (
          <p className="text-sm">
            Reporting guideline: <b>{d.guideline}</b>. Find the checklist on the{' '}
            <a className="text-brand-700 underline dark:text-brand-300" href="https://www.equator-network.org" target="_blank" rel="noopener noreferrer">EQUATOR Network</a>.
          </p>
        )}
        {d && (
          <button
            className="btn-primary min-h-[44px]"
            onClick={async () => {
              const n = await buildSkeleton(p.id, d.id);
              toast(n ? `Added ${n} section${n === 1 ? '' : 's'}` : 'All of this design’s sections are already there');
            }}
          >
            {sorted.length ? 'Add missing sections from this design' : 'Generate skeleton'}
          </button>
        )}
      </Group>
      {d?.systematicReview && (
        <Group title="PROSPERO protocol" hint="Copies your title, question, searches, PICO and outcomes. A linked protocol only gets its empty fields filled — nothing is overwritten.">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-secondary min-h-[44px]"
              onClick={async () => {
                const r = await toProspero(p, searches);
                if (r.created) change({ protocolId: r.id });
                toast(r.created ? `Created ${r.id}` : r.filled ? `Filled ${r.filled} empty field${r.filled === 1 ? '' : 's'} in ${r.id}` : 'Nothing new to copy — the protocol already has these');
              }}
            >
              {protocol ? 'Fill empty protocol fields' : 'Create PROSPERO protocol'}
            </button>
            {protocol && <Link className="btn-ghost min-h-[44px]" to={`/research/${protocol.id}`}>Open {protocol.id}</Link>}
          </div>
        </Group>
      )}
      <Group title="Skeleton" hint={`${sorted.length} sections · about ${total.toLocaleString()} words. Word targets are suggestions — check the journal’s limits.`}>
        <ul className="space-y-2">{sorted.map((s, i) => <SkeletonRow key={s.id} row={s} first={i === 0} last={i === sorted.length - 1} onMove={(dir) => void moveSection(sorted, i, dir)} />)}</ul>
        <button
          className="btn-ghost min-h-[44px]"
          onClick={() => db.researchSections.add({ id: uid(), projectId: p.id, name: 'New section', order: sorted.length, status: 'Not started', checks: [], createdAt: nowIso(), updatedAt: nowIso() })}
        >
          + Section
        </button>
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6 Data sheet and flowchart
// ---------------------------------------------------------------------------

function VariableRow({ row, n }: { row: ResearchVariable; n: number }) {
  const { value: x, change } = useRecord('researchVariables', row);
  if (!x) return null;
  const alt = identifierSuggestion(x.name);
  return (
    <li className={cx('space-y-2 rounded-xl border p-3', alt ? 'border-rose-300 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/30' : 'border-slate-200 dark:border-slate-800')}>
      <div className="flex items-center gap-2">
        <span className="muted w-6 text-xs tabular-nums">{n}</span>
        <input className="input min-w-0 flex-1 font-medium" aria-label={`Variable ${n} name`} value={x.name} placeholder="e.g. age_years" onChange={(e) => change({ name: e.target.value, identifier: !!identifierSuggestion(e.target.value) })} />
        <button className="btn-ghost btn-sm min-h-[40px] min-w-[40px]" aria-label={`Remove variable ${x.name}`} onClick={() => db.researchVariables.delete(x.id)}>✕</button>
      </div>
      {alt && <p className="text-xs font-medium text-rose-800 dark:text-rose-200">⛔ This looks like an identifier. Use instead: {alt}.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" aria-label={`Variable ${n} definition`} placeholder="Definition" value={x.definition ?? ''} onChange={(e) => change({ definition: e.target.value })} />
        <select className="input" aria-label={`Variable ${n} type`} value={x.type ?? ''} onChange={(e) => change({ type: e.target.value })}>
          <option value="">Type…</option>
          {['Number', 'Category', 'Yes / no', 'Ordinal scale', 'Free text (avoid)'].map((t) => <option key={t}>{t}</option>)}
        </select>
        <input className="input" aria-label={`Variable ${n} units or codes`} placeholder="Units or codes (e.g. years; 0 = no, 1 = yes)" value={x.units ?? ''} onChange={(e) => change({ units: e.target.value })} />
        <input className="input" aria-label={`Variable ${n} linked outcome`} placeholder="Linked outcome" value={x.outcome ?? ''} onChange={(e) => change({ outcome: e.target.value })} />
      </div>
    </li>
  );
}

const csvCell = (s = '') => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function Stage6({ p, change }: StageProps) {
  const rules = useRules();
  const vars = useLiveQuery(() => db.researchVariables.where('projectId').equals(p.id).toArray(), [p.id]) ?? [];
  const sorted = [...vars].sort((a, b) => a.order - b.order);
  const flagged = sorted.filter((v) => identifierSuggestion(v.name));
  const slug = p.code.toLowerCase();
  const add = () => db.researchVariables.add({ id: uid(), projectId: p.id, name: '', order: sorted.length, updatedAt: nowIso() });
  const exportSheet = () => {
    if (flagged.length) return toast('Rename the identifier columns first');
    void downloadFile(`${slug}-data-sheet.csv`, sorted.map((v) => csvCell(v.name)).join(',') + '\n', 'text/csv');
  };
  const exportDictionary = () =>
    void downloadFile(`${slug}-data-dictionary.csv`, ['Variable,Definition,Type,Units or codes,Linked outcome', ...sorted.map((v) => [v.name, v.definition, v.type, v.units, v.outcome].map((c) => csvCell(c ?? '')).join(','))].join('\n') + '\n', 'text/csv');
  return (
    <div className="space-y-6">
      <PromptPanel projectId={p.id} stage={6} title="Plan the data sheet and flowchart" prompt={buildPrompt('datasheet', p, rules)} />
      <Group title={`Variables (${sorted.length})`} hint="Aim for at least 20, each tied to an outcome. This is a list of column names — never enter patient rows here.">
        {flagged.length > 0 && <p className="rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium text-rose-900 dark:bg-rose-950/40 dark:text-rose-100">⛔ {flagged.length} identifier column{flagged.length === 1 ? '' : 's'} to replace before you export.</p>}
        <ul className="space-y-2">{sorted.map((v, i) => <VariableRow key={v.id} row={v} n={i + 1} />)}</ul>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary min-h-[44px]" onClick={add}>+ Variable</button>
          <button className="btn-secondary min-h-[44px]" disabled={!sorted.length} onClick={exportSheet}>Export CSV (headers)</button>
          <button className="btn-secondary min-h-[44px]" disabled={!sorted.length} onClick={exportDictionary}>Export data dictionary</button>
        </div>
      </Group>
      <Group title="Study flow" hint="Plain text, top to bottom: who is eligible, who is excluded and why, who is analysed.">
        <LongField label="Flow" mono rows={10} value={p.flow} onChange={(v) => change({ flow: v })} placeholder={'Patients seen in clinic, Jan–Dec\n      ↓\nEligible (n = ?)  →  Excluded (n = ?): reasons\n      ↓\nIncluded (n = ?)\n      ↓\nAnalysed (n = ?)'} />
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7 Prepare data safely
// ---------------------------------------------------------------------------

export function Stage7({ p, change, confirmed }: StageProps) {
  const done = ANON_CHECKLIST.filter((c) => confirmed.has(c.id)).length;
  return (
    <div className="space-y-6">
      <CheckList projectId={p.id} title={`Anonymisation checklist (${done} of ${ANON_CHECKLIST.length})`} items={ANON_CHECKLIST} confirmed={confirmed} />
      <Group title="Summary figures" hint="Aggregated and anonymised only: counts, percentages, means and ranges. Never individual rows.">
        <LongField label="Aggregated summary" rows={6} value={p.summary} onChange={(v) => change({ summary: v })} placeholder={'e.g. n = 84; female 52 (62%); median age 34 years (IQR 27–45); primary outcome achieved in 31 (37%)'} />
      </Group>
    </div>
  );
}
