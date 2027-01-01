import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { PageHeader } from '../components/ui';

const ITEMS = [
  { to: '/research', icon: 'research', title: 'Research', text: 'Research projects from idea to draft, PROSPERO protocols, and your CV list.' },
  { to: '/conferences', icon: 'conference', title: 'Conferences', text: 'Upcoming meetings, abstract deadlines, CME and takeaways.' },
  { to: '/club', icon: 'club', title: 'Interest group', text: 'Meetings, journal clubs, hours and reflections.' },
  { to: '/settings', icon: 'settings', title: 'Settings', text: 'Sync, backups, appearance.' },
];

export default function MorePage() {
  return (
    <div>
      <PageHeader eyebrow="More" title="Everything else" />
      <div className="card divide-y divide-slate-200/80 overflow-hidden dark:divide-slate-800">
        {ITEMS.map((i) => (
          <Link key={i.to} to={i.to} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <Icon name={i.icon} className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg text-slate-900 dark:text-white">{i.title}</span>
              <span className="muted block text-sm">{i.text}</span>
            </span>
            <Icon name="chevron" className="h-4 w-4 text-slate-400" />
          </Link>
        ))}
      </div>
    </div>
  );
}
