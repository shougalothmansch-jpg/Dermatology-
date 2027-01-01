import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import type { Manuscript, ManuscriptSection, Protocol } from '../../db/types';
import { Card, ConfirmDialog, Empty, SaveStatus } from '../../components/ui';
import RichTextEditor from '../../components/RichTextEditor';
import MicButton from '../../components/MicButton';
import { toast } from '../../components/Toast';
import { copyText, cx, downloadFile, nowIso, uid } from '../../lib/utils';

const DEFAULT_SECTIONS = ['Title', 'Abstract', 'Introduction', 'Methods', 'Results', 'Discussion', 'Conclusion', 'References'];

const DEFAULT_SKELETON = `Introduction
- Why this matters (burden, gap)
- What is already known
- Aim of this review

Methods
- Protocol registration (PROSPERO)
- Eligibility (PICO)
- Search and study selection
- Data extraction and risk of bias
- Synthesis

Results
- Study selection (PRISMA flow)
- Study characteristics
- Main findings

Discussion
- Summary of findings
- Comparison with other work
- Strengths and limitations
- Implications for practice and research`;

/** A fresh workspace, starting from what the protocol already says. */
function blank(p: Protocol): Manuscript {
  const f = p.fields;
  return {
    topic: f.question?.trim() || f.title?.trim() || p.name,
    brainstorm: '',
    searches: f.searches?.trim() ? [{ id: uid(), database: 'From protocol', string: f.searches.trim() }] : [{ id: uid(), database: 'PubMed / MEDLINE', string: '' }],
    pico: { p: f.participants ?? '', i: f.intervention ?? '', c: f.comparator ?? '', o: f.mainOutcomes ?? '', s: f.studyTypes ?? '' },
    skeleton: DEFAULT_SKELETON,
    sections: DEFAULT_SECTIONS.map((title) => ({ id: uid(), title, html: '', words: 0 })),
  };
}

const NAV = [
  ['topic', 'Topic'],
  ['brainstorm', 'Brainstorm'],
  ['search', 'Search strings'],
  ['pico', 'PICO'],
  ['skeleton', 'Skeleton'],
  ['draft', 'Draft'],
] as const;

export default function ManuscriptPage() {
  const { id = '' } = useParams();
  const stored = useLiveQuery(() => db.protocols.get(id).then((p) => p ?? null), [id]);
  const cvItem = useLiveQuery(() => db.cvProjects.filter((c) => c.protocolId === id).first(), [id]);
  const [m, setM] = useState<Manuscript | null>(null);
  const [state, setState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [removing, setRemoving] = useState<ManuscriptSection | null>(null);
  const timer = useRef<number>();
  const latest = useRef<Manuscript | null>(null);

  useEffect(() => {
    if (stored && !m) setM(stored.manuscript ?? blank(stored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored]);

  const persist = async () => {
    if (!latest.current) return;
    setState('saving');
    await db.protocols.update(id, { manuscript: latest.current, updatedAt: nowIso() });
    setState('saved');
  };
  const change = (patch: Partial<Manuscript>) => {
    setM((cur) => {
      const next = { ...cur!, ...patch };
      latest.current = next;
      return next;
    });
    setState('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void persist(), 800);
  };
  // save on leaving the page
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (latest.current) void db.protocols.update(id, { manuscript: latest.current, updatedAt: nowIso() });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (stored === undefined) return null;
  if (stored === null)
    return (
      <Empty title="Project not found">
        <Link to="/research" className="text-brand-600 underline">Back to Research</Link>
      </Empty>
    );
  if (!m) return null;

  const setSection = (sid: string, patch: Partial<ManuscriptSection>) => change({ sections: m.sections.map((s) => (s.id === sid ? { ...s, ...patch } : s)) });
  const moveSection = (i: number, d: -1 | 1) => {
    const list = [...m.sections];
    const [x] = list.splice(i, 1);
    list.splice(i + d, 0, x);
    change({ sections: list });
  };
  const totalWords = m.sections.reduce((n, s) => n + s.words, 0);
  const toText = (html: string) => {
    const d = document.createElement('div');
    d.innerHTML = html;
    return d.innerText.trim();
  };
  const exportMd = () => {
    const md = [
      `# ${stored.name}`,
      `## Topic\n${m.topic}`,
      m.brainstorm.trim() && `## Brainstorm\n${m.brainstorm}`,
      `## Search strings\n${m.searches.map((s) => `**${s.database || 'Database'}**${s.date ? ` (run ${s.date}${s.hits ? `, ${s.hits} hits` : ''})` : ''}\n\n\`\`\`\n${s.string}\n\`\`\``).join('\n\n')}`,
      `## PICO\n- Population: ${m.pico.p}\n- Intervention / exposure: ${m.pico.i}\n- Comparator: ${m.pico.c}\n- Outcomes: ${m.pico.o}\n- Study designs: ${m.pico.s}`,
      `## Skeleton\n${m.skeleton}`,
      `# Manuscript draft\n${m.sections.map((s) => `## ${s.title}\n${toText(s.html)}`).join('\n\n')}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    void downloadFile(`${stored.id}-manuscript.md`, md, 'text/markdown');
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link to="/research?tab=protocols" className="btn-ghost">← Protocols</Link>
        <span className="font-mono text-sm font-semibold text-brand-700 dark:text-brand-300">{stored.id}</span>
        <div className="ml-auto flex items-center gap-2">
          <SaveStatus state={state} />
          <button className="btn-secondary" onClick={exportMd}>Export .md</button>
        </div>
      </div>
      <ProjectTabs id={stored.id} active="manuscript" />
      <h1 className="h1 mb-1 text-3xl">{stored.name}</h1>
      <p className="muted mb-6 text-sm">
        {totalWords.toLocaleString()} words drafted · autosaves as you type
        {cvItem && (
          <>
            {' · '}
            <Link to="/research?tab=cv" className="text-brand-600 underline-offset-2 hover:underline dark:text-brand-400">On your CV: {cvItem.status}</Link>
          </>
        )}
      </p>

      <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
        <div className="min-w-0 space-y-5">
          <Card title="Topic">
            <div id="ms-topic" className="scroll-mt-24" />
            <textarea className="input min-h-[70px] text-base" value={m.topic} onChange={(e) => change({ topic: e.target.value })} placeholder="The question your review answers, in one or two sentences." aria-label="Topic" />
          </Card>

          <Card title="Brainstorm" actions={<MicButton onText={(t) => change({ brainstorm: `${m.brainstorm}${m.brainstorm && !m.brainstorm.endsWith('\n') ? ' ' : ''}${t}` })} />}>
            <div id="ms-brainstorm" className="scroll-mt-24" />
            <textarea className="input min-h-[140px]" value={m.brainstorm} onChange={(e) => change({ brainstorm: e.target.value })} placeholder="Ideas, angles, key papers to cite, questions for your supervisor…" aria-label="Brainstorm" />
          </Card>

          <Card
            title="Search strings"
            actions={
              <button className="btn-secondary btn-sm" onClick={() => change({ searches: [...m.searches, { id: uid(), database: '', string: '' }] })}>
                + Database
              </button>
            }
          >
            <div id="ms-search" className="scroll-mt-24 space-y-4">
              {m.searches.map((s, i) => {
                const upd = (patch: Partial<typeof s>) => change({ searches: m.searches.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) });
                return (
                  <div key={s.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <input className="input flex-1 py-1.5" value={s.database} onChange={(e) => upd({ database: e.target.value })} placeholder="Database (PubMed, Embase, Cochrane…)" aria-label={`Database ${i + 1}`} />
                      <input type="date" className="input w-auto py-1.5" value={s.date ?? ''} onChange={(e) => upd({ date: e.target.value })} aria-label="Date run" title="Date run" />
                      <input className="input w-24 py-1.5" value={s.hits ?? ''} onChange={(e) => upd({ hits: e.target.value })} placeholder="Hits" aria-label="Hits" />
                    </div>
                    <textarea className="input min-h-[90px] font-mono text-[13px]" value={s.string} onChange={(e) => upd({ string: e.target.value })} placeholder={'("vitiligo"[MeSH] OR vitiligo[tiab]) AND (child* OR pediatric OR paediatric)'} aria-label={`Search string ${i + 1}`} spellCheck={false} />
                    <div className="mt-2 flex gap-2">
                      <button className="btn-ghost btn-sm" disabled={!s.string.trim()} onClick={async () => toast((await copyText(s.string)) ? 'Search string copied' : 'Copy failed')}>Copy</button>
                      {m.searches.length > 1 && (
                        <button className="btn-ghost btn-sm text-rose-600" onClick={() => change({ searches: m.searches.filter((x) => x.id !== s.id) })}>Remove</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title="PICO">
            <div id="ms-pico" className="scroll-mt-24 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['p', 'P — Population', 'e.g. Children under 18 with non-segmental vitiligo'],
                  ['i', 'I — Intervention / exposure', 'e.g. Topical JAK inhibitors'],
                  ['c', 'C — Comparator', 'e.g. Topical corticosteroids, placebo'],
                  ['o', 'O — Outcomes', 'e.g. ≥50% repigmentation (F-VASI50), adverse events'],
                  ['s', 'S — Study designs', 'e.g. RCTs and cohort studies'],
                ] as const
              ).map(([k, label, ph]) => (
                <label key={k} className={cx('block', k === 's' && 'sm:col-span-2')}>
                  <span className="label">{label}</span>
                  <textarea className="input min-h-[64px]" value={m.pico[k]} onChange={(e) => change({ pico: { ...m.pico, [k]: e.target.value } })} placeholder={ph} />
                </label>
              ))}
            </div>
          </Card>

          <Card title="Skeleton" actions={<span className="muted text-xs">Headings and bullet points</span>}>
            <div id="ms-skeleton" className="scroll-mt-24" />
            <textarea className="input min-h-[260px] font-mono text-[13px] leading-relaxed" value={m.skeleton} onChange={(e) => change({ skeleton: e.target.value })} aria-label="Skeleton" spellCheck={false} />
          </Card>

          <div id="ms-draft" className="scroll-mt-24 space-y-5">
            <div className="flex items-end justify-between gap-3">
              <h2 className="h2">Drafted sections</h2>
              <button className="btn-secondary btn-sm" onClick={() => change({ sections: [...m.sections, { id: uid(), title: 'New section', html: '', words: 0 }] })}>
                + Section
              </button>
            </div>
            {m.sections.map((s, i) => (
              <Card key={s.id}>
                <div id={`sec-${s.id}`} className="mb-3 flex items-center gap-2">
                  <input className="input flex-1 border-transparent bg-transparent px-0 font-display text-xl shadow-none focus:border-slate-300" value={s.title} onChange={(e) => setSection(s.id, { title: e.target.value })} aria-label="Section title" />
                  <span className="muted text-xs tabular-nums">{s.words} words</span>
                  <button className="btn-ghost btn-sm" disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label="Move up">↑</button>
                  <button className="btn-ghost btn-sm" disabled={i === m.sections.length - 1} onClick={() => moveSection(i, 1)} aria-label="Move down">↓</button>
                  <button className="btn-ghost btn-sm text-slate-400" onClick={() => setRemoving(s)} aria-label={`Remove ${s.title}`}>✕</button>
                </div>
                <RichTextEditor value={s.html} minHeight={s.title === 'Title' ? 60 : 180} placeholder={`Write the ${s.title.toLowerCase()}…`} onChange={(html, words) => setSection(s.id, { html, words })} />
              </Card>
            ))}
          </div>
        </div>

        <aside className="hidden lg:sticky lg:top-4 lg:block lg:self-start">
          <Card title="Jump to">
            <ul className="space-y-1 text-sm">
              {NAV.map(([k, label]) => (
                <li key={k}>
                  <button className="hover:text-brand-600" onClick={() => document.getElementById(`ms-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                    {label}
                  </button>
                  {k === 'draft' && (
                    <ul className="mt-1 space-y-0.5 border-l border-slate-200 pl-3 dark:border-slate-800">
                      {m.sections.map((s) => (
                        <li key={s.id}>
                          <button className="muted flex w-full justify-between gap-2 text-xs hover:text-brand-600" onClick={() => document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                            <span className="truncate">{s.title}</span>
                            <span className="tabular-nums">{s.words || ''}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={!!removing}
        title="Remove section?"
        message={<>Remove “{removing?.title}” and its text?</>}
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) change({ sections: m.sections.filter((x) => x.id !== removing.id) });
        }}
      />
    </div>
  );
}

/** Switch between a project's writing space and its PROSPERO protocol. */
export function ProjectTabs({ id, active }: { id: string; active: 'manuscript' | 'protocol' }) {
  return (
    <div data-tabs className="mb-6 inline-flex gap-1 rounded-full border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
      {(
        [
          ['manuscript', 'Manuscript', `/research/${id}/manuscript`],
          ['protocol', 'PROSPERO protocol', `/research/${id}`],
        ] as const
      ).map(([k, label, to]) => (
        <Link key={k} to={to} aria-pressed={active === k} className={cx('rounded-full px-4 py-1.5 text-sm font-medium', active === k ? 'bg-white text-slate-900 shadow-soft dark:bg-slate-800 dark:text-white' : 'text-slate-600 dark:text-slate-400')}>
          {label}
        </Link>
      ))}
    </div>
  );
}
