import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Card, Empty, PageHeader } from '../components/ui';
import { db } from '../db/db';
import type { Term } from '../db/types';
import { normTerm, openTermEditor } from '../lib/terms';
import { formatDate } from '../lib/utils';

/** Your personal dermatology dictionary. */
export default function Dictionary({ embedded = false }: { embedded?: boolean }) {
  const terms = useLiveQuery(() => db.terms.toArray(), []);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<'az' | 'recent'>('az');

  const shown = useMemo(() => {
    const n = normTerm(q);
    const list = (terms ?? []).filter((t) => !n || normTerm(`${t.term} ${t.definition}`).includes(n));
    return sort === 'az' ? list.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' })) : list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [terms, q, sort]);

  const groups = useMemo(() => {
    if (sort !== 'az') return [{ letter: '', items: shown }];
    const m = new Map<string, Term[]>();
    for (const t of shown) {
      const L = /[a-z]/i.test(t.term[0]) ? t.term[0].toUpperCase() : '#';
      m.set(L, [...(m.get(L) ?? []), t]);
    }
    return [...m].map(([letter, items]) => ({ letter, items }));
  }, [shown, sort]);

  if (!terms) return null;

  return (
    <div>
      {embedded ? (
        <div className="mb-4 flex justify-end">
          <button className="btn-primary" onClick={() => openTermEditor({ term: '', foundIn: '' })}>+ Add term</button>
        </div>
      ) : (
        <PageHeader
          title="Dictionary"
          subtitle="Your own dermatology terms."
          actions={
            <button className="btn-primary" onClick={() => openTermEditor({ term: '', foundIn: '' })}>
              + Add term
            </button>
          }
        />
      )}

      <Card className="mb-4">
        <p className="text-sm">
          <b>Adding words as you study:</b> long-press (or double-tap) a word anywhere — a quiz question, an Anki card, Foundations, or a textbook in <b>Text</b> view — then tap <b>＋ Add to dictionary</b> at the bottom of the screen. Drag the selection handles to pick a phrase like “Auspitz sign”.
        </p>
      </Card>

      {terms.length === 0 ? (
        <Empty title="Your dictionary is empty">Add your first term with “+ Add term”, or select a word while you study.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input className="input min-w-0 flex-1" placeholder={`Search ${terms.length} terms…`} value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as 'az' | 'recent')} aria-label="Sort">
              <option value="az">A–Z</option>
              <option value="recent">Newest first</option>
            </select>
          </div>
          {shown.length === 0 && <p className="muted text-sm">No terms match “{q}”.</p>}
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.letter || 'all'}>
                {g.letter && <div className="muted mb-1 px-1 text-xs font-semibold uppercase tracking-wide">{g.letter}</div>}
                <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
                  {g.items.map((t) => {
                    const isOpen = open === t.id;
                    return (
                      <div key={t.id} className="px-4 py-3">
                        <button className="flex w-full items-start gap-2 text-left" onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold">{t.term}</span>
                            {t.definition ? (
                              <span className={isOpen ? 'mt-1 block whitespace-pre-wrap text-sm' : 'muted mt-0.5 line-clamp-1 text-sm'}>{t.definition}</span>
                            ) : (
                              <span className="mt-0.5 block text-sm italic text-amber-600">No meaning yet — tap to add</span>
                            )}
                          </span>
                          <span className="muted text-xs">{isOpen ? '▴' : '▾'}</span>
                        </button>
                        {isOpen && (
                          <div className="mt-2 space-y-2 text-sm">
                            {t.context && <blockquote className="border-l-4 border-slate-300 pl-3 italic text-slate-600 dark:border-slate-600 dark:text-slate-300">{t.context}</blockquote>}
                            <div className="muted text-xs">
                              {t.foundIn ? `Found in ${t.foundIn} · ` : ''}added {formatDate(t.createdAt)}
                            </div>
                            <button className="btn-secondary btn-sm" onClick={() => openTermEditor(t)}>
                              Edit
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
