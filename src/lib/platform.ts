/**
 * Where the app runs. The same code builds two ways:
 *  - the website (GitHub Pages), and
 *  - a Claude artifact (VITE_TARGET=artifact): opened inside Claude, with Claude's
 *    own comment button, automatic sync (Claude's per-person storage), downloads,
 *    dictation, read-aloud and "ask Claude" — no tokens or keys to set up.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const IN_ARTIFACT = import.meta.env.VITE_TARGET === 'artifact';

type Caps = { db: any; user: any; downloads: any; dictation: any; tts: any; sample: any; assets: any };
const caps: Partial<Caps> = {};
let loaded: Promise<void> | null = null;

function use(name: string): Promise<any> {
  const c = (window as any).claude;
  if (!c?.use) return Promise.resolve(null);
  return Promise.resolve(c.use(name)).catch(() => null);
}

/** Resolves the artifact capabilities (once). Each one stays null where this view doesn't offer it. */
export function loadCaps(): Promise<void> {
  if (!IN_ARTIFACT) return Promise.resolve();
  loaded ??= (async () => {
    // the runtime may attach window.claude a moment after the page starts
    for (let i = 0; i < 40 && !(window as any).claude?.use; i++) await new Promise((r) => setTimeout(r, 100));
    const names: (keyof Caps)[] = ['db', 'user', 'downloads', 'dictation', 'tts', 'sample', 'assets'];
    await Promise.all(names.map(async (n) => (caps[n] = await use(n))));
    window.dispatchEvent(new CustomEvent('dermpath-caps'));
  })();
  return loaded;
}

export function cap<K extends keyof Caps>(name: K): Caps[K] | null {
  return caps[name] ?? null;
}

/** Your private id for Claude's storage (null if signed out / not offered). */
export async function userId(): Promise<string | null> {
  await loadCaps();
  try {
    return (await caps.user?.id?.()) ?? null;
  } catch {
    return null;
  }
}

/** Saves a file through Claude (the frame can't download directly). Returns false if declined/unavailable. */
export async function saveViaClaude(filename: string, data: string | Blob): Promise<boolean> {
  await loadCaps();
  const d = caps.downloads;
  if (!d) return false;
  try {
    await d.save({ filename, data });
    return true;
  } catch {
    return false;
  }
}
