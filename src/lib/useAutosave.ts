import { useCallback, useEffect, useRef, useState } from 'react';
import { nowIso } from './utils';

export type SaveState = 'saved' | 'saving' | 'dirty';

/**
 * Autosave with crash rescue, shared by protocols, research projects and drafts.
 *
 *  - Edits are kept in memory and written `delay` ms after the last keystroke.
 *  - Only the fields you changed are saved, so a sync from another device that
 *    changed other fields of the same record isn't overwritten.
 *  - When the app is hidden (switching apps, locking the phone, closing the tab)
 *    pending edits are saved at once and also copied to the device synchronously
 *    (`rescueKey`), then restored next time if the database write didn't finish.
 *
 * The rescue copy stores `{ ...pick(value), at }`.
 */
export function useAutosave<T extends { id: string; updatedAt: string }>(opts: {
  stored: T | null | undefined;
  rescueKey: string;
  pick: (v: T) => Partial<T>;
  save: (v: T, changed: (keyof T)[], updatedAt: string) => Promise<unknown>;
  delay?: number;
}) {
  const { stored, rescueKey, delay = 400 } = opts;
  const [value, setValue] = useState<T | null>(null);
  const [state, setState] = useState<SaveState>('saved');
  const latest = useRef<T | null>(null);
  const changed = useRef(new Set<keyof T>());
  const timer = useRef<number>();
  const fns = useRef(opts);
  fns.current = opts;

  const persist = useCallback(async () => {
    window.clearTimeout(timer.current);
    const v = latest.current;
    if (!v || !changed.current.size) return;
    const keys = [...changed.current];
    changed.current = new Set();
    setState('saving');
    const updatedAt = nowIso();
    try {
      await fns.current.save(v, keys, updatedAt);
    } catch {
      keys.forEach((k) => changed.current.add(k));
      setState('dirty');
      return;
    }
    // keep edits made while saving; just record the new timestamp
    if (latest.current) latest.current = { ...latest.current, updatedAt };
    setValue((d) => (d ? { ...d, updatedAt } : d));
    if (changed.current.size) setState('dirty');
    else {
      setState('saved');
      try {
        localStorage.removeItem(fns.current.rescueKey);
      } catch {
        /* storage unavailable */
      }
    }
  }, []);

  // load (and recover a rescue copy newer than the saved record)
  useEffect(() => {
    if (!stored || (latest.current && latest.current.id === stored.id)) return;
    let initial = stored;
    try {
      const raw = localStorage.getItem(rescueKey);
      const rescue = raw ? (JSON.parse(raw) as Partial<T> & { at: number }) : null;
      if (rescue && rescue.at > Date.parse(stored.updatedAt)) {
        const { at: _at, ...fields } = rescue;
        void _at;
        initial = { ...stored, ...fields };
        Object.keys(fields).forEach((k) => changed.current.add(k as keyof T));
        setState('dirty');
        timer.current = window.setTimeout(() => void persist(), 0);
      } else if (raw) localStorage.removeItem(rescueKey);
    } catch {
      /* storage unavailable */
    }
    latest.current = initial;
    setValue(initial);
  }, [stored, rescueKey, persist]);

  const rescueToDevice = useCallback(() => {
    const v = latest.current;
    if (!v || !changed.current.size) return;
    try {
      localStorage.setItem(fns.current.rescueKey, JSON.stringify({ ...fns.current.pick(v), at: Date.now() }));
    } catch {
      /* ignore */
    }
  }, []);

  const change = useCallback(
    (patch: Partial<T> | ((v: T) => Partial<T>)) => {
      const base = latest.current;
      if (!base) return;
      // computed from the latest edit synchronously, so quick successive edits never overwrite each other
      const p = typeof patch === 'function' ? patch(base) : patch;
      const next = { ...base, ...p };
      latest.current = next;
      Object.keys(p).forEach((k) => changed.current.add(k as keyof T));
      setValue(next);
      setState('dirty');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void persist(), delay);
    },
    [persist, delay],
  );

  useEffect(() => {
    const flush = () => {
      if (changed.current.size) {
        rescueToDevice();
        void persist();
      }
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    const onUnload = (e: BeforeUnloadEvent) => {
      if (changed.current.size) {
        flush();
        e.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onUnload);
      flush(); // leaving the screen
    };
  }, [persist, rescueToDevice]);

  return { value, change, state, flush: persist, latest };
}
