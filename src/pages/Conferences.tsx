import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { Conference, ConferenceRole, ConferenceStatus } from '../db/types';
import { ConfirmDialog, Empty, Field, Modal, PageHeader, Tabs } from '../components/ui';
import { toast } from '../components/Toast';
import { copyText, cx, nowIso, uid } from '../lib/utils';

const STATUSES: ConferenceStatus[] = ['Interested', 'Planning', 'Registered', 'Attended', 'Skipped'];
const ROLES: ConferenceRole[] = ['Attendee', 'Poster', 'Oral presentation', 'Speaker', 'Organiser'];
const DEADLINES = [
  ['abstractDeadline', 'Abstract'],
  ['earlyBirdDeadline', 'Early-bird registration'],
  ['registrationDeadline', 'Registration'],
] as const;

/** today's date where you are (not UTC), as YYYY-MM-DD */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const daysUntilDate = (d: string) => daysUntil(d);
const daysUntil = (d: string) => Math.round((Date.parse(d + 'T00:00:00') - Date.parse(today() + 'T00:00:00')) / 86400000);
const fmt = (d: string, year = true) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : `in ${n} days`);
const isPast = (c: Conference) => c.status === 'Attended' || c.status === 'Skipped' || (!!(c.endDate || c.startDate) && (c.endDate || c.startDate)! < today());

function dateRange(c: Conference) {
  if (!c.startDate) return 'Dates to be announced';
  if (!c.endDate || c.endDate === c.startDate) return fmt(c.startDate);
  const sameYear = c.startDate.slice(0, 4) === c.endDate.slice(0, 4);
  return `${fmt(c.startDate, !sameYear)} – ${fmt(c.endDate)}`;
}

/** The soonest deadline still ahead, across conferences you haven't finished with. */
export function nextDeadline(list: Conference[]) {
  const all = list
    .filter((c) => !isPast(c))
    .flatMap((c) => DEADLINES.filter(([k]) => c[k] && c[k]! >= today()).map(([k, label]) => ({ c, label, date: c[k]! })));
  return all.sort((a, b) => (a.date < b.date ? -1 : 1))[0];
}

const STATUS_STYLE: Record<ConferenceStatus, string> = {
  Interested: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Planning: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  Registered: 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300',
  Attended: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  Skipped: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

export default function ConferencesPage() {
  const list = useLiveQuery(() => db.conferences.toArray(), []);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [editing, setEditing] = useState<Conference | 'new' | null>(null);
  if (!list) return null;

  const upcoming = list.filter((c) => !isPast(c)).sort((a, b) => (a.startDate ?? '9999') < (b.startDate ?? '9999') ? -1 : 1);
  const past = list.filter(isPast).sort((a, b) => ((a.startDate ?? '') > (b.startDate ?? '') ? -1 : 1));
  const next = nextDeadline(list);
  const attended = past.filter((c) => c.status === 'Attended');
  const cme = attended.reduce((n, c) => n + (c.cmeHours ?? 0), 0);
  const presented = attended.filter((c) => c.role && c.role !== 'Attendee').length;

  return (
    <div>
      <PageHeader eyebrow="More" title="Conferences" subtitle="Meetings you're planning, their deadlines, and what you took away." actions={<button className="btn-primary" onClick={() => setEditing('new')}>+ Add conference</button>} />

      {next && (
        <button onClick={() => setEditing(next.c)} className="mb-6 flex w-full items-center gap-4 rounded-2xl bg-slate-900 px-5 py-4 text-left text-slate-50 shadow-lift">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-200">Next deadline</div>
            <div className="mt-1 truncate font-display text-lg">
              {next.label} · {next.c.name}
            </div>
          </div>
          <div className={cx('shrink-0 text-right text-sm', daysUntil(next.date) <= 7 ? 'text-rose-300' : 'text-slate-300')}>
            <div className="font-semibold">{inDays(daysUntil(next.date))}</div>
            <div className="text-xs opacity-80">{fmt(next.date)}</div>
          </div>
        </button>
      )}

      <Tabs
        tabs={[
          { id: 'upcoming', label: 'Upcoming', badge: upcoming.length || undefined },
          { id: 'past', label: 'Past' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'past' && attended.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-3">
          {[
            [attended.length, 'attended'],
            [presented, 'presented at'],
            [cme, 'CME hours'],
          ].map(([n, l]) => (
            <div key={l} className="card px-4 py-3">
              <div className="font-display text-2xl">{n}</div>
              <div className="muted text-xs">{l}</div>
            </div>
          ))}
        </div>
      )}

      {(tab === 'upcoming' ? upcoming : past).length === 0 ? (
        <Empty title={tab === 'upcoming' ? 'No upcoming conferences' : 'No past conferences yet'}>
          {tab === 'upcoming' ? 'Add a meeting you’d like to go to — its dates, deadlines and website — and it will remind you what’s due next.' : 'Conferences move here once they’re over, with your takeaways.'}
        </Empty>
      ) : (
        <ul className="space-y-3">
          {(tab === 'upcoming' ? upcoming : past).map((c) => (
            <ConferenceCard key={c.id} c={c} onEdit={() => setEditing(c)} />
          ))}
        </ul>
      )}

      {editing && <ConferenceEditor conf={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ConferenceCard({ c, onEdit }: { c: Conference; onEdit: () => void }) {
  const starts = c.startDate ? daysUntil(c.startDate) : null;
  const past = isPast(c);
  const deadlines = DEADLINES.filter(([k]) => c[k]).map(([k, label]) => ({ label, date: c[k]!, left: daysUntil(c[k]!) }));
  const safeUrl = c.website && /^https?:\/\//i.test(c.website) ? c.website : c.website ? `https://${c.website}` : undefined;
  return (
    <li className="card p-5">
      <div className="flex items-start gap-3">
        <button onClick={onEdit} className="min-w-0 flex-1 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', STATUS_STYLE[c.status])}>{c.status}</span>
            {c.role && c.role !== 'Attendee' && <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900">{c.role}</span>}
          </div>
          <div className="mt-2 font-display text-xl leading-snug text-slate-900 dark:text-white">{c.name}</div>
          <div className="muted mt-0.5 text-sm">
            {dateRange(c)}
            {(c.location || c.online) && ` · ${[c.location, c.online ? 'Online' : ''].filter(Boolean).join(' / ')}`}
            {!past && starts !== null && starts >= 0 && <span className="text-brand-700 dark:text-brand-300"> · starts {inDays(starts)}</span>}
          </div>
        </button>
        <button className="btn-ghost btn-sm" onClick={onEdit}>
          Edit
        </button>
      </div>

      {!past && deadlines.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {deadlines.map((d) => (
            <li key={d.label} className={cx('rounded-xl px-3 py-1.5 text-xs', d.left < 0 ? 'bg-slate-100 text-slate-400 line-through dark:bg-slate-800' : d.left <= 7 ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
              <b>{d.label}</b> · {fmt(d.date, false)} {d.left >= 0 && `(${inDays(d.left)})`}
            </li>
          ))}
        </ul>
      )}
      {c.abstractTitle && <p className="mt-3 text-sm"><span className="muted">Submitting:</span> <i>{c.abstractTitle}</i></p>}
      {past && c.takeaways && <p className="mt-3 whitespace-pre-wrap border-l-2 border-brand-300 pl-3 text-sm">{c.takeaways}</p>}
      <div className="muted mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {safeUrl && (
          <a href={safeUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
            Website
          </a>
        )}
        {c.registrationId && (
          <button type="button" className="inline-flex min-h-[28px] items-center gap-1 underline-offset-2 hover:underline" title="Copy registration ID" onClick={async () => toast((await copyText(c.registrationId!)) ? 'Registration ID copied' : 'Copy failed')}>
            Registration ID: <span className="font-mono text-slate-700 dark:text-slate-200">{c.registrationId}</span>
          </button>
        )}
        {c.cmeHours ? <span>{c.cmeHours} CME hours</span> : null}
        {c.cost && <span>Cost: {c.cost}</span>}
      </div>
    </li>
  );
}

function ConferenceEditor({ conf, onClose }: { conf: Conference | null; onClose: () => void }) {
  const [c, setC] = useState<Conference>(
    conf ?? { id: uid(), name: '', status: 'Interested', role: 'Attendee', createdAt: nowIso(), updatedAt: nowIso() },
  );
  const [confirmDel, setConfirmDel] = useState(false);
  const set = <K extends keyof Conference>(k: K, v: Conference[K]) => setC((x) => ({ ...x, [k]: v === '' ? undefined : v }));
  const showTakeaways = c.status === 'Attended' || isPast(c);

  const save = async () => {
    if (!c.name.trim()) return;
    const row = { ...c, name: c.name.trim(), updatedAt: nowIso() };
    if (row.endDate && row.startDate && row.endDate < row.startDate) row.endDate = row.startDate;
    await db.conferences.put(row);
    toast(conf ? 'Saved' : 'Conference added');
    onClose();
  };
  const date = (k: 'startDate' | 'endDate' | 'abstractDeadline' | 'earlyBirdDeadline' | 'registrationDeadline', label: string) => (
    <Field label={label}>
      <input type="date" className="input" value={c[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={conf ? 'Edit conference' : 'Add conference'}
      footer={
        <>
          {conf && (
            <button className="btn-ghost mr-auto text-rose-600" onClick={() => setConfirmDel(true)}>
              Delete
            </button>
          )}
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!c.name.trim()} onClick={save}>Save</button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name">
          <input className="input" autoFocus value={c.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Annual dermatology congress 2027" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {date('startDate', 'Starts')}
          {date('endDate', 'Ends')}
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Location">
            <input className="input" value={c.location ?? ''} onChange={(e) => set('location', e.target.value)} placeholder="City, country" />
          </Field>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={!!c.online} onChange={(e) => set('online', e.target.checked)} /> Online too
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status">
            <select className="input" value={c.status} onChange={(e) => set('status', e.target.value as ConferenceStatus)}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Your role">
            <select className="input" value={c.role ?? 'Attendee'} onChange={(e) => set('role', e.target.value as ConferenceRole)}>
              {ROLES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Registration ID" hint="Your registration or confirmation number, to hand at check-in.">
          <input className="input font-mono" autoComplete="off" value={c.registrationId ?? ''} onChange={(e) => set('registrationId', e.target.value)} placeholder="e.g. REG-2027-04815" />
        </Field>
        <div>
          <div className="label mb-2">Deadlines</div>
          <div className="grid gap-3 sm:grid-cols-3">
            {date('abstractDeadline', 'Abstract')}
            {date('earlyBirdDeadline', 'Early-bird')}
            {date('registrationDeadline', 'Registration')}
          </div>
        </div>
        <Field label="Abstract or talk title (optional)">
          <input className="input" value={c.abstractTitle ?? ''} onChange={(e) => set('abstractTitle', e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Website" className="sm:col-span-1">
            <input className="input" inputMode="url" value={c.website ?? ''} onChange={(e) => set('website', e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="CME hours">
            <input className="input" type="number" min={0} step={0.5} value={c.cmeHours ?? ''} onChange={(e) => set('cmeHours', e.target.value === '' ? undefined : Number(e.target.value))} />
          </Field>
          <Field label="Cost">
            <input className="input" value={c.cost ?? ''} onChange={(e) => set('cost', e.target.value)} placeholder="e.g. 450 USD" />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="input min-h-[80px]" value={c.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Travel, sessions to catch, people to meet…" />
        </Field>
        {showTakeaways && (
          <Field label="Takeaways" hint="What you learned and want to remember.">
            <textarea className="input min-h-[100px]" value={c.takeaways ?? ''} onChange={(e) => set('takeaways', e.target.value)} />
          </Field>
        )}
      </div>
      <ConfirmDialog
        open={confirmDel}
        title="Delete conference?"
        message={<>Remove <b>{c.name}</b> and its notes?</>}
        onClose={() => setConfirmDel(false)}
        onConfirm={async () => {
          await db.conferences.delete(c.id);
          toast('Conference deleted');
          onClose();
        }}
      />
    </Modal>
  );
}
