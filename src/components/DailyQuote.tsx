import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { getMeta, setMeta } from '../db/db';
import { QUOTES, quoteForToday } from '../lib/quotes';
import { cx } from '../lib/utils';

/** Today's quote with a skin fact. Double-tap (or double-click) to favourite it. Favourites sync. */
export default function DailyQuote() {
  const q = quoteForToday();
  const favs = useLiveQuery(() => getMeta<string[]>('favQuotes', []), []) ?? [];
  const [open, setOpen] = useState(false);
  const [pop, setPop] = useState(false);
  const lastTap = useRef(0);
  const fav = favs.includes(q.id);

  const toggle = async (id: string) => {
    const cur = await getMeta<string[]>('favQuotes', []);
    const on = !cur.includes(id);
    await setMeta('favQuotes', on ? [...cur, id] : cur.filter((x) => x !== id));
    if (on && id === q.id) {
      setPop(true);
      setTimeout(() => setPop(false), 700);
    }
  };
  // our own double-tap so it works the same on iPhone (no zoom) and Mac
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 350) {
      lastTap.current = 0;
      void toggle(q.id);
    } else lastTap.current = now;
  };
  const saved = QUOTES.filter((x) => favs.includes(x.id));

  return (
    <div className="-mt-4 space-y-2">
      <figure
        onClick={onTap}
        className="relative cursor-pointer select-none rounded-2xl border border-slate-200/70 bg-white/60 px-5 py-4 [touch-action:manipulation] dark:border-slate-800 dark:bg-slate-900/40"
        title="Double-tap to favourite"
      >
        <blockquote className="pr-7 font-display text-lg italic leading-snug text-slate-800 dark:text-slate-100">“{q.quote}”</blockquote>
        <figcaption className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          <span className="font-semibold text-brand-700 dark:text-brand-300">Skin fact · </span>
          {q.fact}
        </figcaption>
        <button
          aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={fav}
          onClick={(e) => {
            e.stopPropagation();
            void toggle(q.id);
          }}
          className={cx('absolute right-3 top-3 text-xl leading-none transition-transform', pop && 'scale-150', fav ? 'text-brand-600' : 'text-slate-300 dark:text-slate-600')}
        >
          {fav ? '♥' : '♡'}
        </button>
      </figure>
      {saved.length > 0 && (
        <div className="px-1">
          <button className="muted text-xs underline-offset-2 hover:underline" onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide' : 'Show'} favourite quotes ({saved.length})
          </button>
          {open && (
            <ul className="mt-2 space-y-2">
              {saved.map((x) => (
                <li key={x.id} className="flex gap-3 rounded-xl bg-white/60 px-4 py-3 text-sm dark:bg-slate-900/40">
                  <div className="flex-1">
                    <div className="font-display italic">“{x.quote}”</div>
                    <div className="muted mt-1 text-xs">{x.fact}</div>
                  </div>
                  <button aria-label="Remove from favourites" className="text-brand-600" onClick={() => void toggle(x.id)}>
                    ♥
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** What the greeting calls you (Settings → Your name). Synced. */
export function useDisplayName() {
  return useLiveQuery(() => getMeta<string | null>('displayName', null), []);
}
export const setDisplayName = (name: string) => setMeta('displayName', name.trim());
