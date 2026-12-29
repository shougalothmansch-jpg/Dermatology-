import { IN_ARTIFACT } from './platform';
import { useEffect, useState } from 'react';

const KEYS = {
  theme: 'dermpath.theme',
  apiKey: 'dermpath.anthropicKey',
  aiEnabled: 'dermpath.aiEnabled',
} as const;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new CustomEvent('dermpath-settings'));
}

function useSetting(key: string): [string | null, (v: string | null) => void] {
  const [val, setVal] = useState<string | null>(() => read(key));
  useEffect(() => {
    const h = () => setVal(read(key));
    window.addEventListener('dermpath-settings', h);
    window.addEventListener('storage', h);
    return () => {
      window.removeEventListener('dermpath-settings', h);
      window.removeEventListener('storage', h);
    };
  }, [key]);
  return [val, (v) => write(key, v)];
}

export type Theme = 'light' | 'dark';

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  write(KEYS.theme, t);
  // also kept with your synced data, so it stays after Claude reloads the app and follows you to other devices
  void import('../db/db').then((m) => m.setMeta('theme', t));
}

/** On start, and whenever sync brings a change: use the saved theme. */
export function watchSavedTheme() {
  void import('dexie').then(({ liveQuery }) =>
    import('../db/db').then((m) =>
      liveQuery(() => m.getMeta<Theme | null>('theme', null)).subscribe((t) => {
        if (!t || t === currentTheme()) return;
        document.documentElement.classList.toggle('dark', t === 'dark');
        write(KEYS.theme, t);
      }),
    ),
  );
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force((x) => x + 1);
    window.addEventListener('dermpath-settings', h);
    return () => window.removeEventListener('dermpath-settings', h);
  }, []);
  return [currentTheme(), setTheme];
}

// Inside Claude, drafting asks Claude itself: no key, always on.
const BUILT_IN = 'claude-built-in';

export function useApiKey(): [string | null, (v: string | null) => void] {
  const [v, set] = useSetting(KEYS.apiKey);
  return IN_ARTIFACT ? [BUILT_IN, () => undefined] : [v, set];
}

export function useAiEnabled(): [boolean, (v: boolean) => void] {
  const [v, set] = useSetting(KEYS.aiEnabled);
  return IN_ARTIFACT ? [true, () => undefined] : [v === 'true', (b) => set(b ? 'true' : null)];
}

export function getApiKey(): string | null {
  return IN_ARTIFACT ? BUILT_IN : read(KEYS.apiKey);
}
