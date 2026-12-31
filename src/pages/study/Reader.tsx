import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import Icon from '../../components/Icon';
import { Empty } from '../../components/ui';
import { toast } from '../../components/Toast';
import { useAiEnabled } from '../../lib/settings';
import { copyText, cx } from '../../lib/utils';
import type { PDFDocumentProxy } from '../../lib/pdf';
import { pageLabel } from './BookFiles';
import GenerateQuestions from './GenerateQuestions';
import QuestionForm from './QuestionForm';
import { useStudyData } from './useStudyData';
import { ContentsPanel, Highlighted, pageHighlights, SearchPanel, searchWords } from './ReaderTools';
import { cleanTerm, contextFor, looksLikeTerm, openTermEditor } from '../../lib/terms';

type Mode = 'page' | 'text';
const MODE_KEY = 'dermpath.readerMode';

export default function Reader() {
  const { fileId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const file = useLiveQuery(() => db.pdfs.get(fileId).then((f) => f ?? null), [fileId]);
  const book = useLiveQuery(async () => (file ? await db.textbooks.get(file.textbookId) : undefined), [file?.textbookId]);
  const data = useStudyData();
  const [aiEnabled] = useAiEnabled();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(() => {
    try {
      return (localStorage.getItem(MODE_KEY) as Mode) || 'page';
    } catch {
      return 'page';
    }
  });
  const [text, setText] = useState<string | null>(null);
  const [selection, setSelection] = useState('');
  const [makeQuestion, setMakeQuestion] = useState<string | null>(null);
  const [generate, setGenerate] = useState(false);
  const [pageInput, setPageInput] = useState('');
  const [panel, setPanel] = useState<'search' | 'contents' | null>(null);
  const [boxes, setBoxes] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const navigate = useNavigate();
  const q = params.get('q') ?? '';
  const words = searchWords(q);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  const total = doc?.numPages ?? file?.pageCount ?? 1;
  const page = Math.min(Math.max(1, parseInt(params.get('page') ?? '1', 10) || 1), total);

  const goto = useCallback(
    (p: number) => {
      const n = Math.min(Math.max(1, p), total);
      setParams(q ? { page: String(n), q } : { page: String(n) }, { replace: true });
      window.scrollTo({ top: 0 });
    },
    [setParams, total, q],
  );

  // open the PDF
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let opened: PDFDocumentProxy | null = null;
    import('../../lib/pdf')
      .then(({ openStoredPdf }) => openStoredPdf(file))
      .then((d) => {
        opened = d;
        if (cancelled) void d.destroy();
        else setDoc(d);
      })
      .catch(() => setError('Could not open this PDF.'));
    return () => {
      cancelled = true;
      void opened?.destroy();
      setDoc(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.id]);

  // remember position
  useEffect(() => {
    setPageInput(String(page));
    if (file) {
      const t = setTimeout(() => db.pdfs.update(file.id, { lastPage: page, readAt: new Date().toISOString() }), 600);
      return () => clearTimeout(t);
    }
  }, [page, file]);

  // render page image
  useEffect(() => {
    if (!doc || mode !== 'page') return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !canvasRef.current || !boxRef.current) return;
      const cssWidth = boxRef.current.clientWidth;
      const base = p.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const viewport = p.getViewport({ scale: (cssWidth / base.width) * dpr });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
      task = p.render({ canvasContext: canvas.getContext('2d')!, viewport });
      await task.promise.catch(() => undefined);
      p.cleanup();
      // mark the searched words on the page
      const b = await pageHighlights(doc, page, cssWidth / base.width, words).catch(() => []);
      if (!cancelled) {
        setBoxes(b);
        if (b.length) {
          const top = canvas.getBoundingClientRect().top + window.scrollY + b[0].y - window.innerHeight / 3;
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, page, mode, q]);

  // extract page text
  useEffect(() => {
    if (!doc || mode !== 'text') return;
    let cancelled = false;
    setText(null);
    import('../../lib/pdf').then(({ pageText }) => pageText(doc, page)).then((t) => !cancelled && setText(t));
    return () => {
      cancelled = true;
    };
  }, [doc, page, mode]);

  useEffect(() => {
    if (mode === 'text' && text && q) textRef.current?.querySelector('[data-hit]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [text, mode, q]);

  // track text selection inside the text view
  useEffect(() => {
    const h = () => {
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      if (sel && node && textRef.current?.contains(node)) setSelection(sel.toString().replace(/\s+/g, ' ').trim());
      else setSelection('');
    };
    document.addEventListener('selectionchange', h);
    return () => document.removeEventListener('selectionchange', h);
  }, []);

  // keyboard paging
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || makeQuestion || generate || panel) return;
      if (e.key === 'ArrowRight') goto(page + 1);
      if (e.key === 'ArrowLeft') goto(page - 1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [page, goto, makeQuestion, generate, panel]);

  const switchMode = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  if (file === undefined) return null;
  if (file === null)
    return (
      <Empty title="PDF not found on this device">
        <Link to="/library?tab=books" className="text-brand-600 underline">Go to Textbooks</Link>
      </Empty>
    );

  // try to preselect the topic linked to this book's chapter, if any
  const guessTopic = data.topics.find((t) => file.name && t.chapters[file.textbookId] && file.name.toLowerCase().includes(`ch ${t.chapters[file.textbookId]}`.toLowerCase()))?.id;

  return (
    <div className="-mt-2">
      <div className="no-print sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-20 -mx-4 mb-3 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95 md:top-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/library?tab=books" className="btn-ghost btn-sm">←</Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{file.name}</div>
            <div className="muted truncate text-xs">{book?.name} · {pageLabel(file, page)}</div>
          </div>
          <button className="btn-ghost btn-sm" onClick={() => setPanel('contents')} aria-label="Contents"><Icon name="contents" className="h-[18px] w-[18px]" /><span className="ml-1 hidden sm:inline">Contents</span></button>
          <button className="btn-ghost btn-sm" onClick={() => setPanel('search')} aria-label="Search the book"><Icon name="search" className="h-[18px] w-[18px]" /><span className="ml-1 hidden sm:inline">Search</span></button>
          <div className="inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
            {(['page', 'text'] as Mode[]).map((m) => (
              <button key={m} className={cx('rounded-md px-2.5 py-1 text-xs font-medium', mode === m ? 'bg-brand-600 text-white dark:bg-brand-500 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300')} onClick={() => switchMode(m)}>
                {m === 'page' ? 'Page' : 'Text'}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => goto(page - 1)} aria-label="Previous page">‹ Prev</button>
          <form
            className="flex items-center gap-1 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              goto(parseInt(pageInput, 10) || page);
            }}
          >
            <input className="input w-16 px-2 py-1 text-center" inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))} aria-label="PDF page" />
            <span className="muted whitespace-nowrap">/ {total}</span>
          </form>
          <button className="btn-secondary btn-sm" disabled={page >= total} onClick={() => goto(page + 1)} aria-label="Next page">Next ›</button>
          {aiEnabled && file.hasText && (
            <button className="btn-ghost btn-sm ml-auto whitespace-nowrap" onClick={() => setGenerate(true)}>✦ AI questions</button>
          )}
        </div>
      </div>

      {q && (
        <div className="no-print mb-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="min-w-0 flex-1 truncate">
            Highlighting “<b>{q}</b>”{boxes.length || mode === 'text' ? '' : ' — not on this page'}
          </span>
          <button className="underline underline-offset-2" onClick={() => setPanel('search')}>Results</button>
          <button aria-label="Clear highlight" onClick={() => setParams({ page: String(page) }, { replace: true })}>✕</button>
        </div>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}

      <div ref={boxRef} className="w-full">
        {mode === 'page' ? (
          <>
            <div className="relative mx-auto w-fit">
              <canvas ref={canvasRef} className="block rounded bg-white shadow-sm" />
              {boxes.map((b, i) => (
                <span key={i} data-hit className="pointer-events-none absolute rounded-sm bg-amber-300/45 mix-blend-multiply" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />
              ))}
            </div>
            {file.hasText && <p className="muted mt-3 text-center text-xs">To quote a passage, switch to <b>Text</b>, select it, then tap “Make question”.</p>}
          </>
        ) : !file.hasText ? (
          <Empty title="No selectable text">This looks like a scanned PDF. You can read it in Page view, but text selection and AI questions need a PDF with a text layer.</Empty>
        ) : (
          <div ref={textRef} data-no-term className="card select-text whitespace-pre-wrap p-4 text-[15px] leading-relaxed sm:p-6" style={{ WebkitUserSelect: 'text' }}>
            {text === null ? <span className="muted">Loading text…</span> : text ? <Highlighted text={text} words={words} /> : <span className="muted">(No text on this page.)</span>}
          </div>
        )}
      </div>

      {selection.length >= 8 && mode === 'text' && (
        <div className="no-print fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom)+var(--badge-h))] z-40 flex justify-center px-4 md:bottom-[calc(1.5rem+var(--badge-h))]">
          <div className="flex max-w-xl items-center gap-2 rounded-xl bg-slate-900 p-2 pl-3 text-sm text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
            <span className="line-clamp-1 min-w-0 flex-1 italic opacity-80">“{selection}”</span>
            <button className="btn-sm rounded-lg bg-white/15 px-2 py-1 dark:bg-slate-900/10" onClick={async () => toast((await copyText(selection)) ? 'Copied' : 'Copy failed')}>Copy</button>
            {looksLikeTerm(selection) && (
              <button
                className="btn-sm whitespace-nowrap rounded-lg bg-white/15 px-2 py-1 dark:bg-slate-900/10"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const sel = window.getSelection();
                  const term = cleanTerm(selection);
                  openTermEditor({ term, context: sel ? contextFor(sel, term) : '', foundIn: `${book?.name ?? file.name}, ${pageLabel(file, page)}` });
                }}
              >
                ＋ Dictionary
              </button>
            )}
            <button className="btn-sm whitespace-nowrap rounded-lg bg-brand-500 px-2.5 py-1 font-semibold text-white" onMouseDown={(e) => e.preventDefault()} onClick={() => setMakeQuestion(selection)}>
              Make question
            </button>
          </div>
        </div>
      )}

      {makeQuestion !== null && data.loaded && (
        <QuestionForm
          data={data}
          question={null}
          defaultTopicId={guessTopic}
          initial={{ type: 'short', textbookId: file.textbookId, source: { fileId: file.id, page, quote: makeQuestion }, answer: makeQuestion }}
          onClose={() => {
            setMakeQuestion(null);
            window.getSelection()?.removeAllRanges();
          }}
        />
      )}
      {panel === 'search' && (
        <SearchPanel
          file={file}
          initial={q}
          onClose={() => setPanel(null)}
          onGo={(id, p, term) => {
            setPanel(null);
            if (id === file.id) setParams({ page: String(p), q: term }, { replace: true });
            else navigate(`/read/${id}?page=${p}&q=${encodeURIComponent(term)}`);
          }}
        />
      )}
      {panel === 'contents' && (
        <ContentsPanel
          file={file}
          doc={doc}
          page={page}
          onClose={() => setPanel(null)}
          onGo={(p) => {
            setPanel(null);
            setParams({ page: String(p) }, { replace: true });
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {generate && data.loaded && (
        <GenerateQuestions data={data} defaultTopicId={guessTopic} initialPages={{ fileId: file.id, from: page, to: Math.min(total, page + 4) }} onClose={() => setGenerate(false)} />
      )}
    </div>
  );
}
