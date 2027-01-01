import { useEffect, useState } from 'react';

/** Shown when another device synced data that only a newer version of the app can read. */
export default function ReloadBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(true);
    window.addEventListener('dermpath-needs-reload', on);
    return () => window.removeEventListener('dermpath-needs-reload', on);
  }, []);
  if (!show) return null;
  return (
    <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
      <span className="min-w-0 flex-1">Another device saved data this copy of Derm Path can’t read yet. Reload to update — nothing has been lost.</span>
      <button className="btn-primary btn-sm min-h-[44px] px-4" onClick={() => location.reload()}>Reload</button>
    </div>
  );
}
