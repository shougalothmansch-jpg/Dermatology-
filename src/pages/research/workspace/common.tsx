import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, type ReactNode } from 'react';
import { db } from '../../../db/db';
import type { OutputSource, ResearchOutput } from '../../../db/types';
import { Modal } from '../../../components/ui';
import MicButton from '../../../components/MicButton';
import { toast } from '../../../components/Toast';
import { LEVELS, remindersFor, reminderById, stageWarnings, type Reminder } from '../../../lib/researchReminders';
import { scanIdentifiers, type IdentifierMatch } from '../../../lib/identifierScan';
import { setCheck } from '../../../lib/research';
import { useAutosave } from '../../../lib/useAutosave';
import { copyText, cx, nowIso, uid } from '../../../lib/utils';

// ---------------------------------------------------------------------------
// reminders
// ---------------------------------------------------------------------------

const LEVEL_STYLE = {
  red: 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100',
  amber: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
  blue: 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100',
};
const LEVEL_TAG = {
  red: 'bg-rose-700 text-white',
  amber: 'bg-amber-600 text-white dark:bg-amber-500 dark:text-amber-950',
  blue: 'bg-sky-700 text-white dark:bg-sky-500 dark:text-sky-950',
};

export function LevelTag({ level }: { level: Reminder['level'] }) {
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', LEVEL_TAG[level])}>
      <span aria-hidden>{LEVELS[level].icon}</span>
      {LEVELS[level].word}
    </span>
  );
}

/** One reminder. Reds are always open; ambers and blues can be folded. */
export function ReminderCard({ r, compact }: { r: Reminder; compact?: boolean }) {
  const [open, setOpen] = useState(!compact || r.level === 'red');
  const canFold = r.level !== 'red';
  return (
    <div data-reminder={r.id} className={cx('rounded-xl border px-3.5 py-2.5 text-sm', LEVEL_STYLE[r.level])}>
      <div className="flex items-start gap-2">
        <LevelTag level={r.level} />
        {canFold ? (
          <button className="min-h-[28px] flex-1 text-left font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
            {r.title}
          </button>
        ) : (
          <span className="flex-1 font-semibold">{r.title}</span>
        )}
        <span className="shrink-0 text-[11px] opacity-70">{r.id}</span>
      </div>
      {open && (
        <div className="mt-1.5 leading-relaxed">
          {r.text}
          <div className="mt-1 text-[11px] opacity-70">{r.source || 'Derm Path addition'}</div>
        </div>
      )}
    </div>
  );
}

/** The warning box at the top of a stage: its own warnings, then the ones that apply everywhere. */
export function StageWarnings({ stage }: { stage: number }) {
  const own = stageWarnings(stage);
  const always = remindersFor('all').filter((r) => !own.includes(r));
  return (
    <div className="space-y-2" aria-label="Warnings for this stage">
      {own.map((r) => <ReminderCard key={r.id} r={r} compact={r.level !== 'red'} />)}
      <details className="group rounded-xl border border-slate-200 px-3.5 py-2 text-sm dark:border-slate-800">
        <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center gap-2 font-medium">
          <span className="muted text-xs">On every stage:</span>
          {(['red', 'amber', 'blue'] as const).map((l) => {
            const n = always.filter((r) => r.level === l).length;
            return n ? <span key={l} className="flex items-center gap-1"><LevelTag level={l} /><span className="text-xs">×{n}</span></span> : null;
          })}
          <span className="muted ml-auto text-xs group-open:hidden">Show</span>
        </summary>
        <div className="mt-2 space-y-2">{always.map((r) => <ReminderCard key={r.id} r={r} />)}</div>
      </details>
      {/* R1 applies to every AI or copy action; it's always visible, never folded */}
      {!own.some((r) => r.id === 'R1') && <ReminderCard r={reminderById('R1')!} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// hard stop 1: nothing leaves the page for an AI tool without a scan
// ---------------------------------------------------------------------------

const session = new Map<string, { confirmed: boolean; allowed: Set<string> }>();
const sess = (projectId: string) => {
  let s = session.get(projectId);
  if (!s) session.set(projectId, (s = { confirmed: false, allowed: new Set() }));
  return s;
};

/**
 * `guard(projectId, text, send)` — runs `send(text)` from the same tap when the text
 * scans clean and was confirmed earlier this session; otherwise opens the check first.
 */
export function useShareGuard() {
  const [req, setReq] = useState<{ projectId: string; text: string; label: string; send: (t: string) => void } | null>(null);
  const guard = (projectId: string, text: string, send: (t: string) => void, label = 'Continue') => {
    const s = sess(projectId);
    if (s.confirmed && scanIdentifiers(text, s.allowed).length === 0) send(text);
    else setReq({ projectId, text, label, send });
  };
  const dialog = req && (
    <ShareCheck
      {...req}
      onClose={() => setReq(null)}
      onSend={(t) => {
        sess(req.projectId).confirmed = true;
        req.send(t);
        setReq(null);
      }}
    />
  );
  return { guard, dialog };
}

function Highlighted({ text, matches }: { text: string; matches: IdentifierMatch[] }) {
  const parts: ReactNode[] = [];
  let at = 0;
  matches.forEach((m, i) => {
    parts.push(text.slice(at, m.start));
    parts.push(<mark key={i} className="rounded bg-rose-200 px-0.5 text-rose-950 dark:bg-rose-800 dark:text-rose-50">{text.slice(m.start, m.end)}</mark>);
    at = m.end;
  });
  parts.push(text.slice(at));
  return <>{parts}</>;
}

function ShareCheck({ projectId, text: initial, label, onClose, onSend }: { projectId: string; text: string; label: string; onClose: () => void; onSend: (t: string) => void }) {
  const s = sess(projectId);
  const [text, setText] = useState(initial);
  const [allowed, setAllowed] = useState(new Set(s.allowed));
  const [sure, setSure] = useState(false);
  const matches = useMemo(() => scanIdentifiers(text, allowed), [text, allowed]);
  const allow = (m: IdentifierMatch) => {
    const next = new Set(allowed).add(m.text.toLowerCase());
    s.allowed.add(m.text.toLowerCase());
    setAllowed(next);
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={matches.length ? 'Possible patient details found' : 'Check before it leaves Derm Path'}
      footer={
        <>
          <button className="btn-secondary min-h-[44px]" onClick={onClose}>Cancel</button>
          <button className="btn-primary min-h-[44px]" disabled={matches.length > 0 || !sure} onClick={() => onSend(text)}>{label}</button>
        </>
      }
    >
      <div className="space-y-4">
        <ReminderCard r={reminderById('R1')!} />
        {matches.length > 0 ? (
          <div>
            <p className="mb-2 text-sm font-medium text-rose-700 dark:text-rose-300">
              {matches.length} thing{matches.length === 1 ? '' : 's'} that may identify a patient. Edit the text below, or mark a match as not an identifier.
            </p>
            <ul className="space-y-1.5">
              {matches.map((m, i) => (
                <li key={`${m.start}-${i}`} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded bg-rose-100 px-1.5 font-mono text-rose-900 dark:bg-rose-900/60 dark:text-rose-100">{m.text}</span>
                  <span className="muted text-xs">{m.kind}</span>
                  <button className="btn-ghost btn-sm ml-auto min-h-[36px]" onClick={() => allow(m)}>Not an identifier</button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <label className="flex min-h-[44px] items-start gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/60">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-600" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>This text contains no patient-identifiable data.</span>
          </label>
        )}
        <p className="muted text-xs">The scan looks for emails, phone numbers, national ID or Iqama numbers, exact dates and labels like MRN or DOB. It can miss things: a clean result doesn’t prove the text is anonymous.</p>
        <div>
          <div className="label">Text to send (edits here change only what is sent — fix your project too)</div>
          <div className="mb-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 p-3 text-[13px] dark:border-slate-800" aria-label="Scanned text">
            <Highlighted text={text} matches={matches} />
          </div>
          <textarea className="input min-h-[120px] font-mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit text to send" />
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// fields
// ---------------------------------------------------------------------------

/** A labelled long-text field with dictation. */
export function LongField({ label, value, onChange, placeholder, rows = 3, hint, mono }: { label: string; value?: string; onChange: (v: string) => void; placeholder?: string; rows?: number; hint?: ReactNode; mono?: boolean }) {
  const id = useMemo(() => `f-${uid()}`, []);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="label mb-0">{label}</label>
        <MicButton onText={(t) => onChange(`${value ?? ''}${value && !/\s$/.test(value) ? ' ' : ''}${t}`)} />
      </div>
      <textarea id={id} className={cx('input', mono && 'font-mono text-[13px]')} rows={rows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {hint && <p className="muted mt-1 text-xs">{hint}</p>}
    </div>
  );
}

export function ShortField({ label, value, onChange, placeholder, type = 'text', className }: { label: string; value?: string | number; onChange: (v: string) => void; placeholder?: string; type?: string; className?: string }) {
  return (
    <label className={cx('block min-w-0', className)}>
      <span className="label">{label}</span>
      <input className="input" type={type} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

/** Autosaves one child record (paper, search, variable…). Saves only the fields changed. */
export function useRecord<T extends { id: string; updatedAt: string }>(table: 'researchPapers' | 'researchSearches' | 'researchVariables' | 'researchSections', row: T) {
  return useAutosave<T>({
    stored: row,
    rescueKey: `dermpath.${table}.${row.id}`,
    pick: (v) => v,
    save: (v, changed, updatedAt) => db.table(table).update(v.id, { ...Object.fromEntries(changed.map((k) => [k, v[k]])), updatedAt }),
    delay: 500,
  });
}

// ---------------------------------------------------------------------------
// checks
// ---------------------------------------------------------------------------

export function useConfirmed(projectId: string) {
  const rows = useLiveQuery(() => db.researchChecks.where('projectId').equals(projectId).toArray(), [projectId]);
  return useMemo(() => new Set((rows ?? []).map((r) => r.checkId)), [rows]);
}

export function CheckList({ projectId, items, confirmed, title }: { projectId: string; items: { id: string; text: string }[]; confirmed: Set<string>; title: string }) {
  return (
    <section aria-label={title}>
      <h3 className="label">{title}</h3>
      <ul className="space-y-1.5">
        {items.map((g) => (
          <li key={g.id}>
            <label className="flex min-h-[44px] items-start gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={confirmed.has(g.id)} onChange={(e) => void setCheck(projectId, g.id, e.target.checked)} />
              <span className={cx(confirmed.has(g.id) && 'muted')}>{g.text}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// saved outputs
// ---------------------------------------------------------------------------

export const SOURCES: OutputSource[] = ['Me', 'Claude', 'ChatGPT', 'NotebookLM', 'Other'];

export async function saveOutput(o: Omit<ResearchOutput, 'id' | 'createdAt' | 'verified'> & { verified?: boolean }) {
  const row: ResearchOutput = { id: uid(), createdAt: nowIso(), verified: o.source === 'Me', ...o };
  await db.researchOutputs.add(row);
  return row;
}

export function PasteResult({ projectId, stage, onClose, defaultTitle }: { projectId: string; stage: number; onClose: () => void; defaultTitle: string }) {
  const [title, setTitle] = useState(defaultTitle);
  const [text, setText] = useState('');
  const [source, setSource] = useState<OutputSource>('ChatGPT');
  return (
    <Modal
      open
      onClose={onClose}
      title="Paste a result"
      footer={
        <>
          <button className="btn-secondary min-h-[44px]" onClick={onClose}>Cancel</button>
          <button
            className="btn-primary min-h-[44px]"
            disabled={!text.trim()}
            onClick={async () => {
              await saveOutput({ projectId, stage, title: title.trim() || defaultTitle, text: text.trim(), source });
              toast(source === 'Me' ? 'Saved' : 'Saved as unverified');
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <ShortField label="Title" value={title} onChange={setTitle} />
        <label className="block">
          <span className="label">Where it came from</span>
          <select className="input" value={source} onChange={(e) => setSource(e.target.value as OutputSource)}>
            {SOURCES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <LongField label="Result" value={text} onChange={setText} rows={8} hint={source === 'Me' ? undefined : 'Saved as unverified until you check it.'} />
      </div>
    </Modal>
  );
}

export function OutputsList({ projectId, stage }: { projectId: string; stage: number }) {
  const list = useLiveQuery(() => db.researchOutputs.where('projectId').equals(projectId).filter((o) => o.stage === stage && !o.idea).toArray(), [projectId, stage]);
  const { guard, dialog } = useShareGuard();
  if (!list?.length) return null;
  return (
    <section aria-label="Saved outputs">
      <h3 className="label">Saved outputs</h3>
      <ul className="space-y-2">
        {list
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((o) => (
            <li key={o.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <details>
                <summary className="flex min-h-[36px] cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{o.title}</span>
                  <span className="muted text-xs">{o.source}</span>
                  {!o.verified && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">⚠ Unverified</span>}
                </summary>
                <div className="mt-2 whitespace-pre-wrap break-words text-sm">{o.text}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="btn-secondary btn-sm min-h-[36px]" onClick={() => db.researchOutputs.update(o.id, { verified: !o.verified })}>
                    {o.verified ? 'Mark unverified' : 'I checked this'}
                  </button>
                  <button className="btn-ghost btn-sm min-h-[36px]" onClick={() => guard(projectId, o.text, async (t) => toast((await copyText(t)) ? 'Copied' : 'Copy failed'), 'Copy')}>Copy</button>
                  <button className="btn-ghost btn-sm min-h-[36px] text-rose-600" onClick={() => db.researchOutputs.delete(o.id)}>Delete</button>
                </div>
              </details>
            </li>
          ))}
      </ul>
      {dialog}
    </section>
  );
}
