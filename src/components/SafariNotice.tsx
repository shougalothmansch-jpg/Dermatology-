import { useState } from 'react';

const KEY = 'dermpath.safariNoticeDismissed';

function inIosSafariTab(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return ios && !standalone;
}

/**
 * On iPhone, a Safari tab and the Home Screen app keep separate storage, so
 * PDFs and questions added in one don't appear in the other. Say so.
 */
export default function SafariNotice() {
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  if (hidden || !inIosSafariTab()) return null;
  return (
    <div className="no-print mb-6 rounded-2xl border border-slate-200/80 bg-white p-4 text-sm text-slate-700 shadow-soft dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
      <div className="font-display text-base text-slate-900 dark:text-white">Install Derm Path for the best experience</div>
      <p className="mt-1">
        On iPhone, data here is <b>separate</b> from the Home Screen app — PDFs, cards and progress added in one won't appear in the other. Tap <b>Share → Add to Home Screen</b> and use only that icon.
      </p>
      <button
        className="mt-2 text-xs font-medium text-brand-700 underline underline-offset-2 dark:text-brand-300"
        onClick={() => {
          try {
            sessionStorage.setItem(KEY, '1');
          } catch {
            /* ignore */
          }
          setHidden(true);
        }}
      >
        Hide for now
      </button>
    </div>
  );
}
