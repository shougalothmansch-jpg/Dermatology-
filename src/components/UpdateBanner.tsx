import { useEffect, useState } from 'react';

/** Shows when a newer release of the app has been published. */
export default function UpdateBanner() {
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      const v = await (await import('../lib/update')).hasUpdate();
      if (alive) setNext(v);
    };
    const t = setTimeout(check, 2000);
    const onVisible = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVisible);
    const every = setInterval(check, 15 * 60 * 1000);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!next) return null;
  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-300 bg-brand-50 p-3 text-sm text-brand-900 dark:border-brand-700 dark:bg-brand-950 dark:text-brand-100">
      <span className="flex-1">
        <b>A new version of Derm Path is ready.</b> Your data stays as it is.
      </span>
      <button
        className="btn-primary btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await (await import('../lib/update')).updateNow();
        }}
      >
        {busy ? 'Updating…' : 'Update now'}
      </button>
    </div>
  );
}
