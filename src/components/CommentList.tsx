import { useEffect, useState } from 'react';
import { cx, formatDateTime } from '../lib/utils';
import type { FeedbackComment } from '../lib/feedback';

export const STATUS: Record<FeedbackComment['status'], { label: string; cls: string }> = {
  sent: { label: 'Sent', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  working: { label: 'Claude is working on it', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  done: { label: 'Done', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  declined: { label: 'Not changed', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
};

/** Your comments to Claude with their status and Claude's replies (newest first). Opening it marks replies as seen. */
export default function CommentList({ maxHeight = '50vh', onNew }: { maxHeight?: string; onNew?: () => void }) {
  const [items, setItems] = useState<FeedbackComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const m = await import('../lib/feedback');
    const c = await m.getCode();
    if (!c) return setItems([]);
    setItems(null);
    setError(null);
    try {
      const list = (await m.listComments(c)).items;
      setItems(list);
      m.markRepliesSeen();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load comments');
      setItems([]);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-2">
        {onNew && <button className="btn-primary btn-sm" onClick={onNew}>+ New comment</button>}
        <button className="btn-ghost btn-sm" onClick={load}>Refresh</button>
      </div>
      {error && <p className="text-rose-600">{error}</p>}
      {items === null ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        !error && <p className="muted">No comments yet. Tap 💬 on any page to send one.</p>
      ) : (
        <ul className="space-y-2 overflow-y-auto" style={{ maxHeight }}>
          {items.map((c) => (
            <li key={c.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className={cx('badge', STATUS[c.status]?.cls)}>{STATUS[c.status]?.label ?? c.status}</span>
                <span className="muted text-xs">{formatDateTime(c.at)} · {c.page}</span>
              </div>
              <p className="whitespace-pre-wrap">{c.note}</p>
              {c.reply && (
                <p className="mt-2 whitespace-pre-wrap rounded-lg bg-brand-50 p-2 text-[13px] text-slate-700 dark:bg-brand-950/50 dark:text-slate-200">
                  <b>Claude:</b> {c.reply}
                </p>
              )}
              {c.deliveryError && <p className="mt-1 text-xs text-rose-600">Not delivered: {c.deliveryError}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="muted text-xs">Changes appear in the app after they're published — reopen the app or use Settings → Check for updates.</p>
    </div>
  );
}
