import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '../../lib/utils';
import { db } from '../../db/db';
import type { Section, Textbook, Topic } from '../../db/types';

export interface StudyData {
  textbooks: Textbook[];
  sections: Section[];
  topics: Topic[];
  topicById: Map<string, Topic>;
  sectionById: Map<string, Section>;
  textbookById: Map<string, Textbook>;
  /** topics grouped by section in display order */
  grouped: { section: Section; topics: Topic[] }[];
  loaded: boolean;
}

export function useStudyData(): StudyData {
  const textbooks = useLiveQuery(() => db.textbooks.orderBy('order').toArray(), []);
  const sections = useLiveQuery(() => db.sections.orderBy('order').toArray(), []);
  const topics = useLiveQuery(() => db.topics.toArray(), []);

  return useMemo(() => {
    const tb = textbooks ?? [];
    const sec = sections ?? [];
    const top = (topics ?? []).slice().sort((a, b) => a.order - b.order);
    const grouped = sec.map((s) => ({ section: s, topics: top.filter((t) => t.sectionId === s.id) }));
    return {
      textbooks: tb,
      sections: sec,
      topics: top,
      topicById: new Map(top.map((t) => [t.id, t])),
      sectionById: new Map(sec.map((s) => [s.id, s])),
      textbookById: new Map(tb.map((t) => [t.id, t])),
      grouped,
      loaded: textbooks !== undefined && sections !== undefined && topics !== undefined,
    };
  }, [textbooks, sections, topics]);
}

/**
 * Topic picker with search: looks like a dropdown; tapping it opens a list you
 * can type into ("pemph", "t cell lymph", "alopecia areata").
 */
export function TopicSelect({
  data,
  value,
  onChange,
  allowEmpty,
  emptyLabel = 'Select a topic…',
  className = 'input',
}: {
  data: StudyData;
  value: string;
  onChange: (id: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = value ? data.topicById.get(value) : undefined;
  return (
    <>
      <button
        type="button"
        className={cx(className, 'flex items-center gap-2 text-left')}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <span className={cx('min-w-0 flex-1 truncate', !current && 'text-slate-400')}>{current?.name ?? emptyLabel}</span>
        <span className="text-xs text-slate-400" aria-hidden>▾</span>
      </button>
      {open && (
        <TopicSearchSheet
          data={data}
          value={value}
          allowEmpty={allowEmpty}
          emptyLabel={emptyLabel}
          onClose={() => setOpen(false)}
          onPick={(id) => {
            onChange(id);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function TopicSearchSheet({
  data,
  value,
  allowEmpty,
  emptyLabel,
  onClose,
  onPick,
}: {
  data: StudyData;
  value: string;
  allowEmpty?: boolean;
  emptyLabel: string;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    // Escape closes only this list, not a dialog underneath it
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }, [onClose]);

  const words = fold(q).split(' ').filter(Boolean);
  const groups = data.grouped
    .map((g) => {
      const sec = fold(g.section.name);
      return {
        section: g.section,
        topics: g.topics.filter((t) => {
          const hay = `${fold(t.name)} ${sec}`;
          return words.every((w) => hay.includes(w));
        }),
      };
    })
    .filter((g) => g.topics.length);
  // best matches first: topics whose own name starts with what you typed
  const flat = groups.flatMap((g) => g.topics);
  const first = words.length ? flat.find((t) => fold(t.name).startsWith(words.join(' '))) ?? flat[0] : undefined;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/50 px-0 pt-[env(safe-area-inset-top)] sm:p-4 sm:pt-[10vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label="Choose a topic" className="card flex max-h-[80dvh] w-full flex-col rounded-t-none p-0 sm:max-w-lg sm:rounded-t-xl">
        <div className="flex items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
          <input
            ref={input}
            className="input flex-1"
            type="search"
            enterKeyHint="go"
            placeholder={`Search ${data.topics.length} topics…`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && first) onPick(first.id);
            }}
          />
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-2">
          {allowEmpty && !words.length && (
            <button className={cx('block w-full rounded-lg px-3 py-2 text-left text-sm', !value ? 'bg-brand-50 font-semibold dark:bg-brand-950' : 'hover:bg-slate-50 dark:hover:bg-slate-800')} onClick={() => onPick('')}>
              {emptyLabel}
            </button>
          )}
          {groups.map((g) => (
            <div key={g.section.id} className="mb-1">
              <div className="sticky top-0 bg-white/95 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900/95">{g.section.name}</div>
              {g.topics.map((t) => (
                <button
                  key={t.id}
                  className={cx(
                    'block w-full rounded-lg px-3 py-2 text-left text-[15px]',
                    t.id === value ? 'bg-brand-50 font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-slate-800',
                    words.length > 0 && t === first && t.id !== value && 'ring-1 ring-brand-300 dark:ring-brand-700',
                  )}
                  onClick={() => onPick(t.id)}
                >
                  {t.name}
                </button>
              ))}
            </div>
          ))}
          {!groups.length && <p className="muted px-3 py-6 text-center text-sm">No topic matches “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}
