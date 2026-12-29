import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from './Toast';
import { cx } from '../lib/utils';
import CommentList from './CommentList';

type Mode = 'off' | 'picking' | 'writing' | 'list' | 'setup';
interface Picked {
  rect: DOMRect;
  info: { kind: string; label: string; context: string; path: string };
}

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
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);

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

  // count Claude's replies you haven't seen yet (checked on start, every few minutes, and after closing the tool)
  useEffect(() => {
    if (mode !== 'off') return;
    let alive = true;
    const check = async () => {
      const m = await import('../lib/feedback');
      const c = await m.getCode();
      if (!c) return alive && setUnread(0);
      try {
        const n = m.unreadReplies((await m.listComments(c)).items);
        if (alive) setUnread(n);
      } catch {
        /* offline — try again later */
      }
    };
    void check();
    const t = setInterval(check, 3 * 60 * 1000);
    const seen = () => setUnread(0);
    window.addEventListener('dermpath-comments-seen', seen);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('dermpath-comments-seen', seen);
    };
  }, [mode]);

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
      toast(r.delivery === 'posted' ? 'Sent to Claude ✓' : 'Sending to GitHub failed — check your token in Settings');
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
    let c: string | null;
    try {
      c = await (await import('../lib/feedback')).getCode();
    } catch {
      toast('Couldn’t open comments — check your internet connection and try again');
      return;
    }
    if (!c) return setMode('setup');
    setPicked(null);
    setMode('picking');
  };

  return (
    <div data-comment-ui className="no-print">
      {/* floating button */}
      {mode === 'off' && (
        <button
          onClick={start}
          aria-label={unread ? `Comment to Claude (${unread} new ${unread === 1 ? 'reply' : 'replies'})` : 'Comment to Claude'}
          title="Comment to Claude"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--badge-h))] right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-slate-900 text-slate-50 shadow-lift transition-transform hover:scale-105 hover:bg-brand-700 dark:bg-slate-100 dark:text-slate-900 md:bottom-[calc(1.25rem+var(--badge-h))] md:right-5"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12Z" />
          </svg>
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-900">
              {unread}
            </span>
          )}
        </button>
      )}

      {/* picking banner + hover outline */}
      {mode === 'picking' && (
        <>
          <div className="fixed inset-x-0 top-0 z-[80] bg-brand-700 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-sm text-white shadow-lg">
            <div className="mb-2 font-medium">Tap the part of the page you want changed</div>
            <div className="flex flex-wrap gap-2">
            <button className="rounded-md bg-white/15 px-3 py-1.5 font-medium" onClick={() => setMode('off')}>Cancel</button>
            <button className="rounded-md bg-white/15 px-3 py-1.5 font-medium" onClick={() => { setPicked(null); setMode('writing'); }}>Whole page</button>
            <button className="ml-auto rounded-md bg-white px-3 py-1.5 font-semibold text-brand-800" onClick={() => setMode('list')}>
              My comments{unread > 0 ? ` (${unread} new)` : ''}
            </button>
            </div>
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
              <button className="btn-ghost ml-auto" onClick={() => setMode('list')}>My comments</button>
            </div>
          </div>
        </Sheet>
      )}

      {/* list of my comments */}
      {mode === 'list' && (
        <Sheet onClose={() => setMode('off')} title="My comments">
          <CommentList onNew={start} />
        </Sheet>
      )}

      {/* not connected yet */}
      {mode === 'setup' && (
        <Sheet onClose={() => setMode('off')} title="Comment to Claude">
          <p className="text-sm">
            Tap anywhere in the app, describe a change, and Claude Code applies it. First connect this device to GitHub in{' '}
            <Link to="/settings" className="font-medium text-brand-700 underline dark:text-brand-300" onClick={() => setMode('off')}>
              Settings → GitHub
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
