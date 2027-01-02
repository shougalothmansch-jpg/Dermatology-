import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createProtocol } from '../../lib/protocols';
import { db, getMeta, setMeta } from '../../db/db';
import type { CvProject, CvStatus, CvType } from '../../db/types';
import { ConfirmDialog, Empty, Field, Modal } from '../../components/ui';
import { toast } from '../../components/Toast';
import { copyText, cx, downloadFile, nowIso, uid } from '../../lib/utils';

const TYPES: CvType[] = ['Original article', 'Case report', 'Review', 'Systematic review', 'Letter', 'Book chapter', 'Poster', 'Oral presentation', 'Quality improvement', 'Grant', 'Award', 'Other'];
const STATUSES: CvStatus[] = ['Idea', 'In progress', 'Submitted', 'Under review', 'Revisions', 'Accepted', 'Published', 'Presented', 'Rejected', 'On hold'];
const ROLES = ['First author', 'Co-first author', 'Co-author', 'Senior / last author', 'Corresponding author', 'Presenter', 'Principal investigator', 'Data collection', 'Supervisor'];

/** The details a CV entry can carry. `def` = on by default (the usual essentials). */
const DETAILS: { key: keyof CvProject; label: string; hint?: string; def: boolean; placeholder?: string; for?: 'pub' | 'talk' | 'grant' }[] = [
  { key: 'authors', label: 'Authors', def: true, placeholder: 'Surname A, Smith J, Lee K', hint: 'In the order they appear. Your name is bolded in the CV.' },
  { key: 'venue', label: 'Journal or meeting', def: true, placeholder: 'e.g. J Am Acad Dermatol' },
  { key: 'year', label: 'Year', def: true, placeholder: '2027' },
  { key: 'volume', label: 'Volume (issue)', def: true, placeholder: '96(2)', for: 'pub' },
  { key: 'pages', label: 'Pages / article no.', def: true, placeholder: '345-352', for: 'pub' },
  { key: 'doi', label: 'DOI', def: true, placeholder: '10.1016/j.jaad…', for: 'pub' },
  { key: 'pmid', label: 'PMID', def: false, placeholder: '38123456', for: 'pub' },
  { key: 'role', label: 'Your role', def: true, hint: 'Programs often ask if you were first author or presenter.' },
  { key: 'status', label: 'Status', def: true, hint: 'Shows “Submitted”, “Under review” etc. for unpublished work.' },
  { key: 'supervisor', label: 'Supervisor / mentor', def: false },
  { key: 'funding', label: 'Funding or grant', def: false, for: 'grant' },
  { key: 'award', label: 'Award or prize', def: false, placeholder: 'e.g. Best poster' },
  { key: 'impact', label: 'Impact factor', def: false, placeholder: 'e.g. 11.5' },
  { key: 'url', label: 'Link', def: false, placeholder: 'https://…' },
];
const defaultShow = () => Object.fromEntries(DETAILS.map((d) => [d.key, d.def]));

/** Which CV section an item goes in. */
function section(p: CvProject): string {
  if (p.type === 'Grant') return 'Grants and funding';
  if (p.type === 'Award') return 'Awards';
  if (p.type === 'Poster' || p.type === 'Oral presentation') return p.status === 'Presented' || p.status === 'Accepted' ? 'Presentations' : 'Presentations (submitted)';
  if (p.status === 'Published' || p.status === 'Accepted') return 'Peer-reviewed publications';
  if (p.status === 'Submitted' || p.status === 'Under review' || p.status === 'Revisions') return 'Manuscripts submitted / under review';
  if (p.status === 'In progress' || p.status === 'Idea') return 'Research in progress';
  return '';
}
const SECTION_ORDER = ['Peer-reviewed publications', 'Manuscripts submitted / under review', 'Presentations', 'Presentations (submitted)', 'Research in progress', 'Grants and funding', 'Awards'];

const STATUS_STYLE: Partial<Record<CvStatus, string>> = {
  Published: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  Accepted: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  Presented: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  Submitted: 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300',
  'Under review': 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300',
  Revisions: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  'In progress': 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
};

/** One CV line, as plain text parts; `me` marks your name for bold. */
export function cvEntry(p: CvProject, myName: string): { text: string; bold?: boolean }[] {
  const on = (k: string) => p.show?.[k] ?? DETAILS.find((d) => d.key === k)?.def;
  const out: { text: string; bold?: boolean }[] = [];
  const push = (text: string, bold = false) => text && out.push({ text, bold });
  if (on('authors') && p.authors) {
    const me = myName.trim();
    const a = p.authors.trim().replace(/\.?$/, '.');
    if (me && a.toLowerCase().includes(me.toLowerCase())) {
      const i = a.toLowerCase().indexOf(me.toLowerCase());
      push(a.slice(0, i));
      push(a.slice(i, i + me.length), true);
      push(a.slice(i + me.length) + ' ');
    } else push(a + ' ');
  }
  push(p.title.trim().replace(/\.?$/, '. '));
  const where: string[] = [];
  if (on('venue') && p.venue) where.push(p.venue.trim());
  let cite = '';
  if (on('year') && p.year) cite += p.year;
  if (on('volume') && p.volume) cite += `;${p.volume}`;
  if (on('pages') && p.pages) cite += `:${p.pages}`;
  if (where.length || cite) push(`${[...where, cite].filter(Boolean).join('. ')}. `);
  if (on('doi') && p.doi) push(`doi:${p.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}. `);
  if (on('pmid') && p.pmid) push(`PMID: ${p.pmid}. `);
  const extra: string[] = [];
  if (on('status') && !['Published', 'Presented'].includes(p.status)) extra.push(p.status);
  if (on('role') && p.role) extra.push(p.role);
  if (p.type !== 'Original article' && !['Grant', 'Award'].includes(p.type)) extra.push(p.type);
  if (on('impact') && p.impact) extra.push(`IF ${p.impact}`);
  if (on('supervisor') && p.supervisor) extra.push(`Supervisor: ${p.supervisor}`);
  if (on('funding') && p.funding) extra.push(`Funding: ${p.funding}`);
  if (on('award') && p.award) extra.push(p.award);
  if (extra.length) push(`[${extra.join(' · ')}]`);
  if (on('url') && p.url) push(` ${p.url}`);
  return out;
}

function buildCv(list: CvProject[], myName: string) {
  const groups = new Map<string, CvProject[]>();
  for (const p of list.filter((x) => x.inCv)) {
    const s = section(p);
    if (!s) continue;
    groups.set(s, [...(groups.get(s) ?? []), p]);
  }
  const byDate = (a: CvProject, b: CvProject) => (b.year ?? b.publishedOn ?? b.submittedOn ?? '').localeCompare(a.year ?? a.publishedOn ?? a.submittedOn ?? '');
  return SECTION_ORDER.filter((s) => groups.has(s)).map((s) => ({ title: s, items: groups.get(s)!.sort(byDate).map((p) => ({ p, parts: cvEntry(p, myName) })) }));
}

export default function CvProjects() {
  const list = useLiveQuery(() => db.cvProjects.toArray(), []);
  const myName = useLiveQuery(() => getMeta<string>('cvName', ''), []) ?? '';
  const [editing, setEditing] = useState<CvProject | 'new' | null>(null);
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');
  const cv = useMemo(() => buildCv(list ?? [], myName), [list, myName]);
  if (!list) return null;

  const done = (p: CvProject) => ['Published', 'Accepted', 'Presented'].includes(p.status);
  const shown = list
    .filter((p) => filter === 'all' || (filter === 'done' ? done(p) : !done(p)))
    .sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt));
  const count = (f: (p: CvProject) => boolean) => list.filter(f).length;

  return (
    <div>
      <div className="mb-5 grid grid-cols-3 gap-3">
        {[
          [count((p) => p.status === 'Published' || p.status === 'Accepted'), 'published'],
          [count((p) => ['Submitted', 'Under review', 'Revisions'].includes(p.status)), 'submitted'],
          [count((p) => p.status === 'Presented'), 'presented'],
        ].map(([n, l]) => (
          <div key={l} className="card px-4 py-3">
            <div className="font-display text-2xl">{n}</div>
            <div className="muted text-xs">{l}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', 'active', 'done'] as const).map((f) => (
          <button key={f} className={cx('rounded-full px-3 py-1 text-sm', filter === f ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-300')} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'active' ? 'In the works' : 'Published & presented'}
          </button>
        ))}
        <span className="flex-1" />
        <button className="btn-secondary btn-sm" disabled={!cv.length} onClick={() => setPreview(true)}>
          CV preview
        </button>
        <button className="btn-primary btn-sm" onClick={() => setEditing('new')}>
          + Add project
        </button>
      </div>

      {shown.length === 0 ? (
        <Empty title={list.length ? 'Nothing here' : 'No projects yet'}>Add papers, case reports, posters, talks, grants and awards. Choose which details go on your CV, then copy the formatted list.</Empty>
      ) : (
        <ul className="space-y-3">
          {shown.map((p) => (
            <li key={p.id} className="card p-5">
              <button className="w-full text-left" onClick={() => setEditing(p)}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', STATUS_STYLE[p.status] ?? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{p.status}</span>
                  <span className="muted text-xs">{p.type}</span>
                  {!p.inCv && <span className="muted text-xs">· not on CV</span>}
                </div>
                <div className="mt-2 font-display text-lg leading-snug text-slate-900 dark:text-white">{p.title}</div>
                <div className="muted mt-0.5 text-sm">{[p.role, p.venue, p.year].filter(Boolean).join(' · ')}</div>
              </button>
              {p.protocolId && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={`/research/${p.protocolId}/manuscript`} className="btn-secondary btn-sm">Manuscript</Link>
                  <Link to={`/research/${p.protocolId}`} className="btn-ghost btn-sm">PROSPERO protocol</Link>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && <ProjectEditor project={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {preview && <CvPreview cv={cv} myName={myName} onClose={() => setPreview(false)} />}
    </div>
  );
}

function ProjectEditor({ project, onClose }: { project: CvProject | null; onClose: () => void }) {
  const [p, setP] = useState<CvProject>(project ?? { id: uid(), title: '', type: 'Original article', status: 'In progress', inCv: true, show: defaultShow(), createdAt: nowIso(), updatedAt: nowIso() });
  const [confirmDel, setConfirmDel] = useState(false);
  const protocols = useLiveQuery(() => db.protocols.toArray(), []);
  const navigate = useNavigate();
  const saveAndGo = async (protocolId: string, page: 'manuscript' | 'protocol') => {
    await db.cvProjects.put({ ...p, protocolId, title: p.title.trim() || 'Untitled project', updatedAt: nowIso() });
    navigate(page === 'manuscript' ? `/research/${protocolId}/manuscript` : `/research/${protocolId}`);
  };
  const startManuscript = async () => {
    const pr = await createProtocol(p.title, { title: p.title.trim() });
    toast('Manuscript page created');
    await saveAndGo(pr.id, 'manuscript');
  };
  const myName = useLiveQuery(() => getMeta<string>('cvName', ''), []) ?? '';
  const set = <K extends keyof CvProject>(k: K, v: CvProject[K]) => setP((x) => ({ ...x, [k]: v === '' ? undefined : v }));
  const toggle = (k: string) => setP((x) => ({ ...x, show: { ...defaultShow(), ...x.show, [k]: !(x.show?.[k] ?? DETAILS.find((d) => d.key === k)?.def) } }));
  const isOn = (k: string) => p.show?.[k] ?? !!DETAILS.find((d) => d.key === k)?.def;
  const kind = p.type === 'Poster' || p.type === 'Oral presentation' ? 'talk' : p.type === 'Grant' ? 'grant' : 'pub';

  const save = async () => {
    if (!p.title.trim()) return;
    await db.cvProjects.put({ ...p, title: p.title.trim(), updatedAt: nowIso() });
    toast(project ? 'Saved' : 'Project added');
    onClose();
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={project ? 'Edit project' : 'Add project'}
      footer={
        <>
          {project && (
            <button className="btn-ghost mr-auto text-rose-600" onClick={() => setConfirmDel(true)}>
              Delete
            </button>
          )}
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!p.title.trim()} onClick={save}>Save</button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title">
          <textarea className="input min-h-[60px]" autoFocus value={p.title} onChange={(e) => set('title', e.target.value)} placeholder="Full title as submitted" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <select className="input" value={p.type} onChange={(e) => set('type', e.target.value as CvType)}>
              {TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={p.status} onChange={(e) => set('status', e.target.value as CvStatus)}>
              {STATUSES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Submitted on">
            <input type="date" className="input" value={p.submittedOn ?? ''} onChange={(e) => set('submittedOn', e.target.value)} />
          </Field>
          <Field label={kind === 'talk' ? 'Presented on' : 'Published on'}>
            <input type="date" className="input" value={p.publishedOn ?? ''} onChange={(e) => set('publishedOn', e.target.value)} />
          </Field>
        </div>

        <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={p.inCv} onChange={(e) => set('inCv', e.target.checked)} />
          <span className="flex-1"><b>Include on my CV</b></span>
        </label>

        <div>
          <div className="label mb-1">Details for the CV</div>
          <p className="muted mb-3 text-xs">Switch on what this entry should show. The usual essentials are on already.</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {DETAILS.filter((d) => !d.for || d.for === kind || (kind === 'pub' && d.for === 'grant')).map((d) => {
              const on = isOn(d.key as string);
              return (
                <li key={d.key as string} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex-1 text-sm font-medium">{d.label}</span>
                    <button
                      role="switch"
                      aria-checked={on}
                      aria-label={`Show ${d.label} on CV`}
                      onClick={() => toggle(d.key as string)}
                      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700')}
                    >
                      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[1.375rem]' : 'left-0.5')} />
                    </button>
                  </div>
                  {on && d.key !== 'status' && (
                    <div className="mt-2">
                      {d.key === 'role' ? (
                        <select className="input" aria-label="Your role" value={p.role ?? ''} onChange={(e) => set('role', e.target.value)}>
                          <option value="">—</option>
                          {ROLES.map((r) => <option key={r}>{r}</option>)}
                        </select>
                      ) : (
                        <input className="input" value={(p[d.key] as string) ?? ''} onChange={(e) => set(d.key, e.target.value as never)} placeholder={d.placeholder} aria-label={d.label} />
                      )}
                      {d.hint && <p className="muted mt-1 text-xs">{d.hint}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div className="label mb-1">Manuscript and protocol</div>
          <p className="muted mb-3 text-xs">Link this project to its writing space (topic, search strings, PICO, skeleton, draft) and PROSPERO protocol.</p>
          {protocols && protocols.length > 0 && (
            <select className="input mb-3" aria-label="Linked manuscript" value={p.protocolId ?? ''} onChange={(e) => set('protocolId', e.target.value)}>
              <option value="">Not linked</option>
              {protocols.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}
            </select>
          )}
          <div className="flex flex-wrap gap-2">
            {p.protocolId ? (
              <>
                <button className="btn-secondary btn-sm" onClick={() => saveAndGo(p.protocolId!, 'manuscript')}>Open manuscript</button>
                <button className="btn-ghost btn-sm" onClick={() => saveAndGo(p.protocolId!, 'protocol')}>Open protocol</button>
              </>
            ) : (
              <button className="btn-secondary btn-sm" disabled={!p.title.trim()} onClick={startManuscript}>+ Start a manuscript page</button>
            )}
          </div>
        </div>
        <Field label="Private notes" hint="Not shown on the CV.">
          <textarea className="input min-h-[70px]" value={p.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Reviewer comments, next steps, co-author emails…" />
        </Field>

        {p.title.trim() && p.inCv && (
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
            <div className="label mb-1">On your CV it reads</div>
            <Entry parts={cvEntry(p, myName)} />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmDel}
        title="Delete project?"
        message={<>Remove <b>{p.title}</b>? Its interview prep answers are removed too.</>}
        onClose={() => setConfirmDel(false)}
        onConfirm={async () => {
          await db.transaction('rw', db.cvProjects, db.meta, async () => {
            await db.cvProjects.delete(p.id);
            await db.meta.delete(`interview:${p.id}`); // its interview prep
          });
          toast('Project deleted');
          onClose();
        }}
      />
    </Modal>
  );
}

function Entry({ parts }: { parts: { text: string; bold?: boolean }[] }) {
  return <>{parts.map((x, i) => (x.bold ? <b key={i}>{x.text}</b> : <span key={i}>{x.text}</span>))}</>;
}

function CvPreview({ cv, myName, onClose }: { cv: ReturnType<typeof buildCv>; myName: string; onClose: () => void }) {
  const [name, setName] = useState(myName);
  const plain = cv.map((s) => `${s.title.toUpperCase()}\n${s.items.map((it, i) => `${i + 1}. ${it.parts.map((x) => x.text).join('')}`).join('\n')}`).join('\n\n');
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>CV – research</title><style>body{font-family:Georgia,serif;max-width:46rem;margin:2rem auto;line-height:1.5;color:#111}h2{font-size:1rem;text-transform:uppercase;letter-spacing:.06em;border-bottom:1px solid #999;margin-top:2rem}li{margin:.4rem 0}</style></head><body>${cv
    .map((s) => `<h2>${esc(s.title)}</h2><ol>${s.items.map((it) => `<li>${it.parts.map((x) => (x.bold ? `<b>${esc(x.text)}</b>` : esc(x.text))).join('')}</li>`).join('')}</ol>`)
    .join('')}</body></html>`;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="CV preview"
      footer={
        <>
          <button className="btn-secondary" onClick={() => downloadFile('cv-research.html', html, 'text/html')}>Save as file</button>
          <button className="btn-primary" onClick={async () => toast((await copyText(plain)) ? 'Copied — paste it into your CV' : 'Copy failed')}>Copy text</button>
        </>
      }
    >
      <Field label="Your name in author lists" hint="Bolded in each entry, e.g. “Surname A”.">
        <input className="input max-w-xs" value={name} onChange={(e) => {
          setName(e.target.value);
          void setMeta('cvName', e.target.value);
        }} />
      </Field>
      <div className="mt-5 space-y-6 font-serif">
        {cv.map((s) => (
          <section key={s.title}>
            <h3 className="mb-2 border-b border-slate-300 pb-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-600 dark:border-slate-700 dark:text-slate-400">{s.title}</h3>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-relaxed">
              {s.items.map((it) => (
                <li key={it.p.id}>
                  <Entry parts={it.parts} />
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Modal>
  );
}
