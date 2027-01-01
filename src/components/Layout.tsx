import { NavLink, Outlet, useLocation } from 'react-router-dom';
import Icon from './Icon';
import Logo from './Logo';
import { IN_ARTIFACT } from '../lib/platform';
import { useTheme } from '../lib/settings';
import { cx } from '../lib/utils';
import { ToastHost } from './Toast';
import SafariNotice from './SafariNotice';
import UpdateBanner from './UpdateBanner';
import ReloadBanner from './ReloadBanner';
import MovedBanner from './MovedBanner';
import CommentTool from './CommentTool';
import TermPicker from './TermPicker';


export const NAV = [
  { to: '/', label: 'Today', icon: 'today', end: true },
  { to: '/learn', label: 'Learn', icon: 'learn' },
  { to: '/library', label: 'Library', icon: 'library' },
  { to: '/write', label: 'Write', icon: 'write' },
  { to: '/more', label: 'More', icon: 'more', also: ['/research', '/club', '/conferences', '/settings'] },
];

export default function Layout() {
  const [theme, setTheme] = useTheme();
  const { pathname } = useLocation();
  const isActive = (n: (typeof NAV)[number], active: boolean) => active || !!n.also?.some((p) => pathname.startsWith(p));
  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar (desktop) */}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200/70 px-4 py-7 dark:border-slate-800 md:flex">
        <NavLink to="/" className="mb-10 flex items-center gap-2.5 px-3">
          <Logo className="h-7 w-7" />
          <span className="font-display text-[1.35rem] tracking-tight text-slate-900 dark:text-white">Derm Path</span>
        </NavLink>
        <nav className="flex flex-1 flex-col gap-0.5">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive: a }) =>
                cx(
                  'flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] transition-colors',
                  isActive(n, a)
                    ? 'bg-white font-medium text-slate-900 shadow-soft dark:bg-slate-800 dark:text-white dark:shadow-none'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                )
              }
            >
              <Icon name={n.icon} className="h-[18px] w-[18px]" />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <button className="btn-ghost justify-start gap-3 px-4 text-slate-500" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="h-[18px] w-[18px]" />
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </aside>

      {/* Top bar (mobile) */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-slate-50/85 px-5 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl dark:bg-slate-950/85 md:hidden">
        <NavLink to="/" className="flex items-center gap-2">
          <Logo className="h-6 w-6" />
          <span className="font-display text-lg tracking-tight text-slate-900 dark:text-white">Derm Path</span>
        </NavLink>
        <button className="btn-ghost h-9 w-9 p-0 text-slate-500" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="h-[18px] w-[18px]" />
        </button>
      </header>

      <main className="min-w-0 flex-1 px-5 pb-[calc(7rem+var(--badge-h))] pt-3 sm:px-8 md:pb-[calc(3rem+var(--badge-h))] md:pt-10 lg:px-14">
        <div className="mx-auto max-w-5xl">
          <ReloadBanner />
          {!IN_ARTIFACT && (
            <>
              <MovedBanner />
              <UpdateBanner />
              <SafariNotice />
            </>
          )}
          <Outlet />
        </div>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="no-print fixed inset-x-0 bottom-[var(--badge-h)] z-30 grid grid-cols-5 border-t border-slate-200/70 bg-slate-50/[0.97] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/[0.97] md:hidden">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive: a }) =>
              cx('flex flex-col items-center gap-1 pb-1.5 pt-2.5 text-[11px] tracking-wide transition-colors', isActive(n, a) ? 'text-brand-700 dark:text-brand-300' : 'text-slate-400 dark:text-slate-500')
            }
          >
            <Icon name={n.icon} className="h-[22px] w-[22px]" />
            {n.label}
          </NavLink>
        ))}
      </nav>
      <TermPicker />
      {/* inside Claude, comments use Claude's own Comment button above the app */}
      {!IN_ARTIFACT && <CommentTool />}
      <ToastHost />
    </div>
  );
}
