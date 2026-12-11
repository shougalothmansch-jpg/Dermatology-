import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from './Toast';
import { cx, formatDateTime } from '../lib/utils';
import type { FeedbackComment } from '../lib/feedback';

type Mode = 'off' | 'picking' | 'writing' | 'list' | 'setup';
interface Picked {
  rect: DOMRect;
  info: { kind: string; label: string; context: string; path: string };
}

const STATUS: Record<FeedbackComment['status'], { label: string; cls: string }> = {
  sent: { label: 'Sent', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  working: { label: 'Claude is working on it', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  done: { label: 'Done', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  declined: { label: 'Not changed', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
};

/**
 * The 💬 button on every page: tap it, tap any part of the page, describe the
 * change you want, and it is sent to Claude Code to apply.
 */
export default function CommentTool() {
  const [mode, setMode] = useState<Mode>('off');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<FeedbackComment[] | null>(null);
  const [code, setCodeState] = useState<string | null | undefined>(undefined);
  const location = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    import('../lib/feedback').then((m) => m.getCode()).then(setCodeState);
  }, [mode]);

  // close when navigating away
  useEffect(() => {
    if (mode === 'picking' || mode === 'writing') {
      setMode('off');
      setPicked(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const isOurs = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-comment-ui]');

  // picking: intercept taps anywhere on the page
  const onPick = useCallback(async (e: Event) => {
    if (isOurs(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    // select when the finger/mouse is released (on touch screens the blocked touch never becomes a click)
    if (e.type !== 'pointerup' || !(e.target instanceof Element)) return;
    // swallow the click that follows this tap, so the tapped button doesn't also fire
    // (never the comment tool's own buttons, and only one click)
    const swallow = (ev: Event) => {
      if (isOurs(ev.target)) return;
      ev.preventDefault();
      ev.stopPropagation();
      window.removeEventListener('click', swallow, true);
    };
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true), 600);
    const { describeElement } = await import('../lib/feedback');
    const { target, info } = describeElement(e.target);
    setPicked({ rect: target.getBoundingClientRect(), info });
    setHover(null);
    setMode('writing');
    setTimeout(() => box.current?.focus(), 50);
  }, []);
  const onMove = useCallback(async (e: MouseEvent) => {
    if (isOurs(e.target) || !(e.target instanceof Element)) return setHover(null);
    const { describeElement } = await import('../lib/feedback');
    setHover(describeElement(e.target).target.getBoundingClientRect());
  }, []);

  useEffect(() => {
    if (mode !== 'picking') return;
    const opts = { capture: true, passive: false } as AddEventListenerOptions;
    for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click'] as const) document.addEventListener(t, onPick, opts);
    document.addEventListener('mousemove', onMove, true);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMode('off');
    document.addEventListener('keydown', esc);
    return () => {
      for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click'] as const) document.removeEventListener(t, onPick, opts);
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('keydown', esc);
      setHover(null);
    };
  }, [mode, onPick, onMove]);

  const loadList = async () => {
    const m = await import('../lib/feedback');
    const c = await m.getCode();
    if (!c) return;
    setItems(null);
    try {
      setItems((await m.listComments(c)).items);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load comments');
      setItems([]);
    }
  };

  const send = async () => {
    const code = await (await import('../lib/feedback')).getCode();
    if (!note.trim() || !code) return;
    setBusy(true);
    try {
      const m = await import('../lib/feedback');
      const r = await m.sendComment(code, {
        note: note.trim(),
        route: location.pathname + location.search,
        page: m.pageName(),
        element: picked?.info ?? null,
        device: m.deviceName(),
        viewport: `${window.innerWidth}×${window.innerHeight}`,
        version: __APP_VERSION__,
      });
      if (r.delivery === 'posted') toast('Sent to Claude ✓');
      else if (r.delivery === 'saved-only') toast('Saved — connect GitHub in Settings so Claude receives it');
      else toast('Saved, but sending to GitHub failed — check your token in Settings');
      setNote('');
      setPicked(null);
      setMode('off');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not send');
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    // read fresh: the device may have just been connected in Settings
    const c = await (await import('../lib/feedback')).getCode();
    setCodeState(c);
    if (!c) return setMode('setup');
    setPicked(null);
    setMode('picking');
  };

  if (code === undefined) return null;

  return (
    <div data-comment-ui className="no-print">
      {/* floating button */}
      {mode === 'off' && (
        <button
          onClick={start}
          aria-label="Comment to Claude"
          title="Comment to Claude"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--badge-h))] right-3 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-lg text-white shadow-lg ring-2 ring-white/70 hover:bg-brand-700 dark:bg-brand-500 dark:ring-slate-900 md:bottom-[calc(1.25rem+var(--badge-h))] md:right-5"
        >
          💬
        </button>
      )}

      {/* picking banner + hover outline */}
      {mode === 'picking' && (
        <>
          <div className="fixed inset-x-0 top-0 z-[80] flex items-center gap-3 bg-brand-700 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-sm text-white shadow-lg">
            <span className="flex-1 font-medium">Tap the part of the page you want changed</span>
            <button className="rounded-md bg-white/15 px-3 py-1.5 font-medium" onClick={() => setMode('off')}>Cancel</button>
            <button className="rounded-md bg-white/15 px-3 py-1.5 font-medium" onClick={() => { setPicked(null); setMode('writing'); }}>Whole page</button>
          </div>
          {hover && <Outline rect={hover} dashed />}
        </>
      )}

      {picked && (mode === 'writing') && <Outline rect={picked.rect} />}

      {/* write the comment */}
      {mode === 'writing' && (
        <Sheet onClose={() => setMode('off')} title="Comment to Claude">
          <div className="space-y-3 text-sm">
            <p className="muted">
              {picked ? (
                <>
                  On: <b className="text-slate-800 dark:text-slate-100">{picked.info.kind}</b>
                  {picked.info.label && <> “{picked.info.label}”</>}
                  {picked.info.context && picked.info.context !== picked.info.label && <> · in “{picked.info.context}”</>}
                </>
              ) : (
                <>On: this whole page</>
              )}
            </p>
            <textarea
              ref={box}
              className="input min-h-[110px]"
              placeholder="What should change? e.g. “Make this button bigger”, “Show the page number here”, “This text is confusing — say … instead”"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={!note.trim() || busy} onClick={send}>{busy ? 'Sending…' : 'Send to Claude'}</button>
              <button className="btn-secondary" onClick={() => setMode('picking')}>Pick another spot</button>
              <button className="btn-ghost ml-auto" onClick={() => { setMode('list'); void loadList(); }}>My comments</button>
            </div>
          </div>
        </Sheet>
      )}

      {/* list of my comments */}
      {mode === 'list' && (
        <Sheet onClose={() => setMode('off')} title="My comments">
          <div className="space-y-3 text-sm">
            <div className="flex gap-2">
              <button className="btn-primary btn-sm" onClick={start}>+ New comment</button>
              <button className="btn-ghost btn-sm" onClick={loadList}>Refresh</button>
            </div>
            {items === null ? (
              <p className="muted">Loading…</p>
            ) : items.length === 0 ? (
              <p className="muted">No comments yet.</p>
            ) : (
              <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
                {items.map((c) => (
                  <li key={c.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className={cx('badge', STATUS[c.status]?.cls)}>{STATUS[c.status]?.label ?? c.status}</span>
                      <span className="muted text-xs">{formatDateTime(c.at)} · {c.page}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{c.note}</p>
                    {c.reply && <p className="mt-1 rounded bg-slate-50 p-2 text-xs dark:bg-slate-800">Claude: {c.reply}</p>}
                    {c.deliveryError && <p className="mt-1 text-xs text-rose-600">Not delivered: {c.deliveryError}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="muted text-xs">Changes appear in the app after they're published — reopen the app or use Settings → Check for updates.</p>
          </div>
        </Sheet>
      )}

      {/* not connected yet */}
      {mode === 'setup' && (
        <Sheet onClose={() => setMode('off')} title="Comment to Claude">
          <p className="text-sm">
            Tap anywhere in the app, describe a change, and Claude Code applies it. First connect this device in{' '}
            <Link to="/settings" className="font-medium text-brand-700 underline dark:text-brand-300" onClick={() => setMode('off')}>
              Settings → Comment to Claude
            </Link>
            .
          </p>
        </Sheet>
      )}
    </div>
  );
}

function Outline({ rect, dashed }: { rect: DOMRect; dashed?: boolean }) {
  return (
    <div
      className={cx('pointer-events-none fixed z-[75] rounded-md border-2', dashed ? 'border-dashed border-brand-500 bg-brand-500/10' : 'border-amber-500 bg-amber-400/15')}
      style={{ left: rect.left - 3, top: rect.top - 3, width: rect.width + 6, height: rect.height + 6 }}
    />
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[var(--badge-h)] z-[85] flex justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4">
      <div className="card w-full max-w-lg p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="h2">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
