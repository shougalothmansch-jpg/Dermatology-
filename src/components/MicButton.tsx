import { useEffect, useRef, useState } from 'react';
import { canListen, dictate } from '../lib/voice';
import { IN_ARTIFACT } from '../lib/platform';
import { cx } from '../lib/utils';
import { toast } from './Toast';

/**
 * 🎤 toggle for voice typing. Each finished phrase goes to onText; what you're
 * saying right now shows under the button.
 */
export default function MicButton({ onText, className, label = 'Speak' }: { onText: (text: string) => void; className?: string; label?: string }) {
  const [, rerender] = useState(0);
  useEffect(() => {
    const f = () => rerender((n) => n + 1);
    window.addEventListener('dermpath-caps', f);
    return () => window.removeEventListener('dermpath-caps', f);
  }, []);
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState('');
  const stop = useRef<(() => void) | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => () => stop.current?.(), []);

  const toggle = () => {
    if (on) {
      stop.current?.();
      return;
    }
    if (!canListen()) {
      toast('Voice typing isn’t available here — tap the 🎤 on your iPhone keyboard to dictate instead.');
      return;
    }
    setOn(true);
    stop.current = dictate({
      onFinal: (t) => cb.current(t),
      onInterim: setInterim,
      onEnd: (err) => {
        setOn(false);
        setInterim('');
        stop.current = null;
        if (err === 'denied') toast('Microphone blocked — allow it in iPhone Settings › Safari › Microphone (or Settings › Privacy › Speech Recognition).');
        else if (err === 'error') toast('Voice typing stopped — tap 🎤 to start again.');
      },
    });
  };

  // inside Claude, dictation is offered only in some views (e.g. Chrome or the desktop app)
  if (IN_ARTIFACT && !canListen()) return null;
  return (
    <span className={cx('inline-flex flex-col items-start', className)}>
      <button
        type="button"
        className={cx('btn-sm inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium', on ? 'animate-pulse border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
        aria-pressed={on}
      >
        {on ? '■ Stop' : `🎤 ${label}`}
      </button>
      {on && <span className="muted mt-1 line-clamp-2 text-xs italic">{interim || 'Listening…'}</span>}
    </span>
  );
}

/** Joins dictated text onto what's already typed. */
export function appendSpoken(prev: string, said: string): string {
  const s = said.trim();
  if (!s) return prev;
  if (!prev.trim()) return s.charAt(0).toUpperCase() + s.slice(1);
  return /[\s\n]$/.test(prev) ? prev + s : `${prev} ${s}`;
}
