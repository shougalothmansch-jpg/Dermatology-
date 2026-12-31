import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db, getMeta, setMeta } from '../../db/db';
import type { BookFile } from '../../db/types';
import type { OutlineItem, PDFDocumentProxy } from '../../lib/pdf';
import { cx } from '../../lib/utils';
import { pageLabel } from './BookFiles';

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The words of a search, for highlighting (the whole phrase first). */
export function searchWords(q: string): string[] {
  const t = q.trim();
  if (!t) return [];
  const words = t.split(/\s+/).filter((w) => w.length >= 2);
  return [...new Set([t, ...words])];
}

export interface Hit {
  fileId: string;
  page: number;
  before: string;
  match: string;
  after: string;
}

/** Finds a phrase (or, failing that, all its words) in the saved page text. */
export async function searchPages(q: string, fileId: string | null, limit = 300): Promise<{ hits: Hit[]; pages: number }> {
  const phrase = norm(q.trim().replace(/\s+/g, ' '));
  if (phrase.length < 2) return { hits: [], pages: 0 };
  const words = phrase.split(' ').filter((w) => w.length >= 2);
  const hits: Hit[] = [];
  let pages = 0;
  const coll = fileId ? db.pdfPages.where('fileId').equals(fileId) : db.pdfPages.toCollection();
  await coll.each((row) => {
    pages++;
    if (hits.length >= limit) return;
    const flat = row.text.replace(/\s+/g, ' ');
    const low = norm(flat);
    let at = low.indexOf(phrase);
    let len = phrase.length;
    if (at < 0) {
      // every word somewhere on the page: show the first one
      if (words.length < 2 || !words.every((w) => low.includes(w))) return;
      at = low.indexOf(words[0]);
      len = words[0].length;
    }
    let n = 0;
    while (at >= 0 && n < 3 && hits.length < limit) {
      hits.push({
        fileId: row.fileId,
        page: row.page,
        before: (at > 70 ? '…' : '') + flat.slice(Math.max(0, at - 70), at),
        match: flat.slice(at, at + len),
        after: flat.slice(at + len, at + len + 90) + (at + len + 90 < flat.length ? '…' : ''),
      });
      n++;
      at = low.indexOf(low.slice(at, at + len), at + len);
    }
  });
  hits.sort((a, b) => (a.fileId === b.fileId ? a.page - b.page : a.fileId < b.fileId ? -1 : 1));
  return { hits, pages };
}

/** Text with the searched words marked. */
export function Highlighted({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map(escapeRe).sort((a, b) => b.length - a.length).join('|')})`, 'gi');
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 ? (
          <mark key={i} data-hit className="rounded bg-amber-200/80 px-0.5 text-inherit dark:bg-amber-500/40">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Yellow boxes over the words on the rendered page image. */
export async function pageHighlights(doc: PDFDocumentProxy, pageNum: number, scale: number, words: string[]): Promise<{ x: number; y: number; w: number; h: number }[]> {
  if (!words.length) return [];
  const page = await doc.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const content = await page.getTextContent();
  const targets = words.map(norm).filter((w) => w.length >= 2);
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  for (const it of content.items as { str?: string; transform?: number[]; width?: number }[]) {
    if (!it.str || !it.transform || !it.width) continue;
    const low = norm(it.str);
    const [a, b, , , e, f] = it.transform;
    const size = Math.hypot(a, b) || 10;
    for (const t of targets) {
      let at = low.indexOf(t);
      while (at >= 0) {
        const x0 = e + (it.width * at) / it.str.length;
        const x1 = e + (it.width * (at + t.length)) / it.str.length;
        const [vx0, vy0, vx1, vy1] = viewport.convertToViewportRectangle([x0, f - size * 0.25, x1, f + size * 0.85]);
        boxes.push({ x: Math.min(vx0, vx1), y: Math.min(vy0, vy1), w: Math.abs(vx1 - vx0), h: Math.abs(vy1 - vy0) });
        at = low.indexOf(t, at + t.length);
      }
    }
  }
  return boxes;
}

export function SearchPanel({ file, initial, onGo, onClose }: { file: BookFile; initial: string; onGo: (fileId: string, page: number, q: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(initial);
  const [scope, setScope] = useState<'book' | 'all'>('book');
  const [res, setRes] = useState<{ hits: Hit[]; pages: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const files = useLiveQuery(() => db.pdfs.toArray().then((l) => new Map(l.map((f) => [f.id, f]))), []);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes(null);
      return;
    }
    setBusy(true);
    let live = true;
    const t = setTimeout(() => {
      void searchPages(term, scope === 'book' ? file.id : null).then((r) => {
        if (live) {
          setRes(r);
          setBusy(false);
        }
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, scope, file.id]);

  const indexed = file.indexedPages ?? 0;
  const stillIndexing = scope === 'book' ? indexed < file.pageCount : [...(files?.values() ?? [])].some((f) => f.hasText && (f.indexedPages ?? 0) < f.pageCount);

  return (
    <Drawer title="Search" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const first = res?.hits[0];
          if (first) onGo(first.fileId, first.page, q.trim());
        }}
      >
        <input ref={input} className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a word or phrase…" aria-label="Words to find" enterKeyHint="search" />
      </form>
      <div className="mt-2 flex items-center gap-1 text-xs">
        {(['book', 'all'] as const).map((s) => (
          <button key={s} className={cx('rounded-full px-3 py-1', scope === s ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-300')} onClick={() => setScope(s)}>
            {s === 'book' ? 'This PDF' : 'All textbooks'}
          </button>
        ))}
        <span className="muted ml-auto">{busy ? 'Searching…' : res ? `${res.hits.length >= 300 ? '300+' : res.hits.length} result${res.hits.length === 1 ? '' : 's'}` : ''}</span>
      </div>
      {!file.hasText && scope === 'book' && <p className="muted mt-3 text-sm">This PDF has no text layer (it’s a scan), so it can’t be searched.</p>}
      {stillIndexing && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Still reading the book’s text{scope === 'book' ? ` (${indexed} of ${file.pageCount} pages so far)` : ''} — results will grow as it finishes.</p>}
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {res?.hits.map((h, i) => {
          const f = files?.get(h.fileId);
          return (
            <li key={i}>
              <button className="w-full py-2.5 text-left text-sm" onClick={() => onGo(h.fileId, h.page, q.trim())}>
                <div className="label mb-0.5">
                  {scope === 'all' && f ? `${f.name} · ` : ''}
                  {pageLabel(f, h.page)}
                </div>
                <div className="leading-snug text-slate-700 dark:text-slate-300">
                  {h.before}
                  <mark className="rounded bg-amber-200/80 px-0.5 font-semibold text-inherit dark:bg-amber-500/40">{h.match}</mark>
                  {h.after}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {res && !res.hits.length && !busy && <p className="muted mt-4 text-sm">No matches{stillIndexing ? ' yet' : ''}.</p>}
    </Drawer>
  );
}

// ---------------------------------------------------------------------------
// contents
// ---------------------------------------------------------------------------

export interface TocEntry {
  title: string;
  page: number;
}
const tocKey = (fileId: string) => `toc:${fileId}`;

export function ContentsPanel({ file, doc, page, onGo, onClose }: { file: BookFile; doc: PDFDocumentProxy | null; page: number; onGo: (page: number) => void; onClose: () => void }) {
  const [outline, setOutline] = useState<OutlineItem[] | null>(null);
  const mine = useLiveQuery(() => getMeta<TocEntry[]>(tocKey(file.id), []), [file.id]) ?? [];
  const [title, setTitle] = useState('');
  const [found, setFound] = useState<TocEntry[] | null>(null);

  useEffect(() => {
    if (!doc) return;
    let live = true;
    void import('../../lib/pdf').then((m) => m.getChapters(doc)).then((o) => live && setOutline(o)).catch(() => live && setOutline([]));
    return () => {
      live = false;
    };
  }, [doc]);

  const save = (list: TocEntry[]) => setMeta(tocKey(file.id), [...list].sort((a, b) => a.page - b.page));
  const add = () => {
    if (!title.trim()) return;
    void save([...mine.filter((m) => m.page !== page), { title: title.trim(), page }]);
    setTitle('');
  };

  // chapter headings at the top of pages, e.g. "Chapter 8  Psoriasis"
  const detect = async () => {
    const out: TocEntry[] = [];
    await db.pdfPages
      .where('fileId')
      .equals(file.id)
      .each((p) => {
        // the heading is the page's first line or two (a running page number may come first)
        const lines = p.text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3);
        const at = lines.findIndex((l) => /^(?:\d{1,4}\s+)?(chapter|section|part)\s+(\d{1,3}|[ivxlc]{1,6})\b/i.test(l));
        if (at < 0) return;
        const m = lines[at].match(/^(?:\d{1,4}\s+)?(chapter|section|part)\s+(\d{1,3}|[ivxlc]{1,6})\b[\s.:–-]*(.*)$/i)!;
        // name on the same line, else the next short line
        let name = m[3].trim() || (lines[at + 1] && lines[at + 1].length <= 70 && !/[.!?]$/.test(lines[at + 1]) ? lines[at + 1] : '');
        name = name.replace(/\s+\d{1,4}$/, '').slice(0, 70);
        out.push({ title: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${name ? ` · ${name}` : ''}`, page: p.page });
      });
    // keep the first page of each chapter number
    const seen = new Set<string>();
    setFound(out.filter((e) => {
      const k = e.title.split(' · ')[0].toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }));
  };

  const current = useMemo(() => {
    const all = [...(outline ?? []).map((o) => o.page), ...mine.map((m) => m.page)].filter((p) => p <= page);
    return all.length ? Math.max(...all) : 0;
  }, [outline, mine, page]);

  return (
    <Drawer title="Contents" onClose={onClose}>
      {outline === null ? (
        <p className="muted text-sm">Reading the book’s contents…</p>
      ) : outline.length > 0 ? (
        <>
          <div className="label mb-1">From the PDF</div>
          <ul className="mb-5">
            {outline.map((o, i) => (
              <li key={i}>
                <button
                  onClick={() => onGo(o.page)}
                  className={cx('flex w-full items-baseline gap-3 rounded-lg py-1.5 pr-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800', o.page === current && 'font-semibold text-brand-700 dark:text-brand-300')}
                  style={{ paddingLeft: `${0.5 + o.depth * 1}rem` }}
                >
                  <span className="min-w-0 flex-1">{o.title}</span>
                  <span className="muted shrink-0 text-xs tabular-nums">{pageLabel(file, o.page).replace(/^p\.\s*/, '')}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted mb-4 text-sm">This PDF has no built-in contents. Add your own links below{file.hasText ? ', or find the chapter headings automatically' : ''}.</p>
      )}

      <div className="label mb-1">Your links</div>
      {mine.length === 0 && <p className="muted mb-2 text-xs">Go to a page, name it, and it appears here as a link.</p>}
      <ul className="mb-3">
        {mine.map((m) => (
          <li key={m.page} className="flex items-center gap-1">
            <button onClick={() => onGo(m.page)} className={cx('flex min-w-0 flex-1 items-baseline gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800', m.page === current && 'font-semibold text-brand-700 dark:text-brand-300')}>
              <span className="min-w-0 flex-1 truncate">{m.title}</span>
              <span className="muted shrink-0 text-xs tabular-nums">{pageLabel(file, m.page)}</span>
            </button>
            <button className="btn-ghost btn-sm text-slate-400" aria-label={`Remove ${m.title}`} onClick={() => void save(mine.filter((x) => x !== m))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="input flex-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Name for ${pageLabel(file, page)}…`} aria-label="Link name" />
        <button className="btn-primary btn-sm" disabled={!title.trim()}>
          Add
        </button>
      </form>

      {file.hasText && (
        <div className="mt-5">
          {found === null ? (
            <button className="btn-secondary btn-sm" onClick={() => void detect()}>
              Find chapter headings
            </button>
          ) : found.length === 0 ? (
            <p className="muted text-xs">No “Chapter …” headings found{(file.indexedPages ?? 0) < file.pageCount ? ' yet — the book is still being read' : ''}.</p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="label flex-1">Found {found.length} headings</div>
                <button
                  className="btn-primary btn-sm"
                  onClick={() => {
                    const have = new Set(mine.map((m) => m.page));
                    void save([...mine, ...found.filter((f) => !have.has(f.page))]);
                    setFound(null);
                  }}
                >
                  Add all
                </button>
              </div>
              <ul className="mt-1 max-h-60 overflow-y-auto text-sm">
                {found.map((f) => (
                  <li key={f.page}>
                    <button className="flex w-full gap-3 px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => onGo(f.page)}>
                      <span className="min-w-0 flex-1 truncate">{f.title}</span>
                      <span className="muted text-xs">{pageLabel(file, f.page)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}

function Drawer({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-label={title}>
      <button className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px]" aria-label="Close" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-md flex-col bg-white shadow-lift dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] dark:border-slate-800">
          <h2 className="flex-1 font-display text-xl">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
