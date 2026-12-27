/**
 * Reliable app updates. iPhone often resumes the Home Screen app from memory, so the
 * browser never re-checks for a new version. We check ourselves (version.json is
 * built with each release and never cached) and, if a newer release exists, offer
 * an update that replaces the offline copy. Your data (IndexedDB) is untouched.
 */
const URL_ = `${import.meta.env.BASE_URL}version.json`;

export async function latestVersion(): Promise<string | null> {
  try {
    const res = await fetch(`${URL_}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return ((await res.json()) as { version?: string }).version ?? null;
  } catch {
    return null; // offline
  }
}

export async function hasUpdate(): Promise<string | null> {
  void navigator.serviceWorker?.getRegistration().then((r) => r?.update().catch(() => undefined));
  const v = await latestVersion();
  return v && v !== __APP_VERSION__ ? v : null;
}

/** Drops the offline copy and reloads from the website, so the newest release loads for sure. */
export async function updateNow() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    // GitHub Pages lets browsers keep pages for 10 minutes: refresh the page itself so the reload can't pick up the old one
    const base = import.meta.env.BASE_URL;
    await Promise.all([base, `${base}index.html`].map((u) => fetch(u, { cache: 'reload' }).catch(() => undefined)));
  } finally {
    window.location.reload();
  }
}
