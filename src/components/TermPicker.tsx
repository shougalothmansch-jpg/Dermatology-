import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { db } from '../db/db';
import type { Term } from '../db/types';
import { pageName } from '../lib/feedback';
import { cleanTerm, contextFor, definitionsFromBooks, findTerm, looksLikeTerm, onOpenTerm, type BookDefinition, type TermDraft } from '../lib/terms';
import { nowIso, uid } from '../lib/utils';
import { toast } from './Toast';
import { ConfirmDialog, Field, Modal } from './ui';
import MicButton, { appendSpoken } from './MicButton';

/**
 * Select a word anywhere (long-press or double-tap on iPhone) and a bar offers
 * to add it to your dictionary. Also hosts the add/edit dialog for the whole app.
 */
export default function TermPicker() {
  const [pick, setPick] = useState<{ term: string; context: string; existing?: Term } | null>(null);
  const [editing, setEditing] = useState<TermDraft | Term | null>(null);
  const hide = useRef<number>();
  const loc = useLocation();

  useEffect(() => onOpenTerm((d) => setEditing(d)), []);

  useEffect(() => {
    let seq = 0;
    const h = () => {
      const sel = document.getSelection();
      const raw = sel?.toString() ?? '';
      const node = sel?.anchorNode;
      const el = node && (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement);
      const skip = !el || !!el.closest('input, textarea, select, [contenteditable=true], [data-no-term], [role=dialog]');
      if (!sel || sel.isCollapsed || skip || !looksLikeTerm(raw)) {
        // keep the bar a moment: on iPhone, tapping it can clear the selection before the tap lands
        window.clearTimeout(hide.current);
        hide.current = window.setTimeout(() => setPick(null), 4000);
        return;
      }
      window.clearTimeout(hide.current);
      const term = cleanTerm(raw);
      const context = contextFor(sel, term);
      const my = ++seq;
      void findTerm(term).then((existing) => my === seq && setPick({ term, context, existing }));
    };
    document.addEventListener('selectionchange', h);
    return () => {
      document.removeEventListener('selectionchange', h);
      window.clearTimeout(hide.current);
    };
  }, []);

  // a new page means a new selection
  useEffect(() => setPick(null), [loc.pathname]);

  return (
    <>
      {pick && !editing && (
        <div className="no-print fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom)+var(--badge-h))] z-40 flex justify-center px-4 md:bottom-[calc(1.5rem+var(--badge-h))]">
          <div className="flex max-w-xl items-center gap-2 rounded-xl bg-slate-900 p-2 pl-3 text-sm text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
            <span className="line-clamp-1 min-w-0 flex-1 font-medium">{pick.term}</span>
            <button
              className="whitespace-nowrap rounded-lg bg-brand-500 px-2.5 py-1 font-semibold text-white"
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setEditing(pick.existing ?? { term: pick.term, context: pick.context, foundIn: pageName() });
                setPick(null);
              }}
            >
              {pick.existing ? '📖 In your dictionary' : '＋ Add to dictionary'}
            </button>
            <button className="rounded-lg px-1.5 py-1 opacity-70" aria-label="Close" onPointerDown={(e) => e.preventDefault()} onClick={() => setPick(null)}>
              ✕
            </button>
          </div>
        </div>
      )}
      {editing && (
        <TermEditor
          draft={editing}
          onClose={() => {
            setEditing(null);
            window.getSelection()?.removeAllRanges();
          }}
        />
      )}
    </>
  );
}

function isSaved(d: TermDraft | Term): d is Term {
  return 'id' in d;
}

export function TermEditor({ draft, onClose }: { draft: TermDraft | Term; onClose: () => void }) {
  const [term, setTerm] = useState(draft.term);
  const [definition, setDefinition] = useState(isSaved(draft) ? draft.definition : '');
  const [context, setContext] = useState(draft.context ?? '');
  const [foundIn, setFoundIn] = useState(draft.foundIn ?? '');
  const [existing, setExisting] = useState<Term | undefined>(isSaved(draft) ? draft : undefined);
  const [books, setBooks] = useState<BookDefinition[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const bookNames = useRef(new Map<string, { name: string; offset: number }>());

  // adding a word that's already there → edit that entry instead of making a duplicate
  useEffect(() => {
    if (isSaved(draft)) return;
    void findTerm(draft.term).then((t) => {
      if (!t) return;
      setExisting(t);
      setDefinition(t.definition);
      setContext(t.context || draft.context || '');
      setFoundIn(t.foundIn || draft.foundIn || '');
      toast('Already in your dictionary');
    });
  }, [draft]);

  const lookUp = async () => {
    setSearching(true);
    try {
      const [files, tbs] = await Promise.all([db.pdfs.toArray(), db.textbooks.toArray()]);
      bookNames.current = new Map(files.map((f) => [f.id, { name: tbs.find((t) => t.id === f.textbookId)?.name ?? f.name, offset: f.pageOffset ?? 0 }]));
      setBooks(await definitionsFromBooks(cleanTerm(term)));
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    const t = cleanTerm(term);
    if (!t) return;
    const now = nowIso();
    const other = await findTerm(t);
    if (other && other.id !== existing?.id) {
      toast(`“${other.term}” is already in your dictionary`);
      return;
    }
    const row: Term = {
      id: existing?.id ?? uid(),
      term: t,
      definition: definition.trim(),
      context: context.trim() || undefined,
      foundIn: foundIn.trim() || undefined,
      topicId: existing?.topicId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await db.terms.put(row);
    toast(existing ? 'Saved' : `Added “${t}” to your dictionary`);
    onClose();
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={existing ? 'Dictionary entry' : 'Add to dictionary'}
        footer={
          <>
            {existing && (
              <button className="btn-ghost mr-auto text-rose-600" onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            )}
            <button className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary" disabled={!cleanTerm(term)} onClick={save}>
              Save
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Term">
            <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. Acantholysis" autoFocus={!draft.term} />
          </Field>
          <Field label="Meaning" hint="In your own words, or pick a definition from your textbooks.">
            <textarea className="input min-h-[96px]" value={definition} onChange={(e) => setDefinition(e.target.value)} placeholder="What it means…" autoFocus={!!draft.term} />
            <MicButton className="mt-1" onText={(t) => setDefinition((d) => appendSpoken(d, t))} />
          </Field>
          <div>
            <button className="btn-secondary btn-sm" disabled={searching || cleanTerm(term).length < 3} onClick={lookUp}>
              {searching ? 'Searching your textbooks…' : '🔎 Find a definition in my textbooks'}
            </button>
            {books && !books.length && <p className="muted mt-2 text-sm">No defining sentence found in your indexed textbooks.</p>}
            {books && books.length > 0 && (
              <ul className="mt-2 space-y-2">
                {books.map((b) => {
                  const book = bookNames.current.get(b.fileId);
                  const cite = `${book?.name ?? 'Textbook'}, p. ${b.page + (book?.offset ?? 0)}`;
                  return (
                    <li key={b.fileId + b.page + b.sentence.slice(0, 20)} className="rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-700">
                      <p>{b.sentence}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="muted flex-1 text-xs">— {cite}</span>
                        <button
                          className="btn-ghost btn-sm"
                          onClick={() => {
                            setDefinition((d) => (d.trim() ? `${d.trim()}\n\n${b.sentence} (${cite})` : `${b.sentence} (${cite})`));
                            if (!foundIn) setFoundIn(cite);
                          }}
                        >
                          Use this
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <Field label="Where I saw it" hint="The sentence it came from.">
            <textarea className="input min-h-[60px] text-sm" value={context} onChange={(e) => setContext(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Found in">
            <input className="input text-sm" value={foundIn} onChange={(e) => setFoundIn(e.target.value)} placeholder="e.g. Learn › Review, or Bolognia p. 112" />
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this term?"
        message={`“${existing?.term}” will be removed from your dictionary.`}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (existing) await db.terms.delete(existing.id);
          toast('Deleted');
          onClose();
        }}
      />
    </>
  );
}
