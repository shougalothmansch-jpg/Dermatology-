import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { getMeta, setMeta } from '../db/db';

/** Original marks, all on the same ink tile with rosewood accents. */
const INK = '#1d1a17';
const IVORY = '#faf8f5';
const ROSE = '#dba5ae';
const DEEP = '#c47885';

export const LOGOS: { id: string; name: string; art: ReactNode }[] = [
  {
    id: 'path',
    name: 'The path',
    art: (
      <>
        <path d="M9 22c3-9 11-9 14-12" stroke={IVORY} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <circle cx="11" cy="12" r="2.4" fill={ROSE} />
        <circle cx="21" cy="21" r="1.9" fill={DEEP} />
      </>
    ),
  },
  {
    id: 'layers',
    name: 'Skin layers',
    art: (
      <>
        <path d="M7 11c3-2 6 2 9 0s6-2 9 0" stroke={ROSE} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M7 16c3-2 6 2 9 0s6-2 9 0" stroke={IVORY} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M7 21c3-2 6 2 9 0s6-2 9 0" stroke={IVORY} strokeOpacity=".55" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'follicle',
    name: 'Hair follicle',
    art: (
      <>
        <path d="M6 12h20" stroke={IVORY} strokeOpacity=".5" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M16 6v15" stroke={IVORY} strokeWidth="2" strokeLinecap="round" />
        <path d="M12.5 20.5a3.5 3.5 0 1 0 7 0c0-2-1.6-3.2-3.5-3.2s-3.5 1.2-3.5 3.2z" fill={ROSE} />
        <circle cx="16" cy="21" r="1.2" fill={INK} />
      </>
    ),
  },
  {
    id: 'scope',
    name: 'Dermatoscope',
    art: (
      <>
        <circle cx="14" cy="14" r="6.5" stroke={IVORY} strokeWidth="2.2" fill="none" />
        <circle cx="14" cy="14" r="2.6" fill={ROSE} />
        <path d="M19 19l5.5 5.5" stroke={DEEP} strokeWidth="2.8" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'cells',
    name: 'Keratinocytes',
    art: (
      <>
        {[
          [11, 11.5, ROSE],
          [21, 11.5, IVORY],
          [16, 20, IVORY],
        ].map(([x, y, c], i) => (
          <path
            key={i}
            d={`M${+x - 4} ${y}l2-3.5h4l2 3.5-2 3.5h-4z`}
            fill="none"
            stroke={c as string}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        ))}
        <circle cx="11" cy="11.5" r="1.1" fill={ROSE} />
      </>
    ),
  },
  {
    id: 'drop',
    name: 'Dewdrop',
    art: (
      <>
        <path d="M16 6.5c4 5 6.5 8.4 6.5 11.6a6.5 6.5 0 0 1-13 0c0-3.2 2.5-6.6 6.5-11.6z" fill={ROSE} />
        <path d="M13 18.5a3 3 0 0 0 3 3" stroke={IVORY} strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'leaf',
    name: 'Healing leaf',
    art: (
      <>
        <path d="M8 24C8 14 14 8 25 8c0 11-6 16-17 16z" fill={ROSE} />
        <path d="M8 24c4-5 8-9 13-12" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'monogram',
    name: 'Monogram',
    art: (
      <>
        <text x="16" y="21.5" textAnchor="middle" fontFamily="Fraunces Variable, Georgia, serif" fontSize="15" fontStyle="italic" fill={IVORY}>
          Dp
        </text>
        <circle cx="24" cy="9" r="1.8" fill={ROSE} />
      </>
    ),
  },
];

export function LogoArt({ id, className }: { id?: string; className?: string }) {
  const logo = LOGOS.find((l) => l.id === id) ?? LOGOS[0];
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill={INK} />
      {logo.art}
    </svg>
  );
}

export const useLogo = () => useLiveQuery(() => getMeta<string>('logo', 'path'), []);
export const setLogo = (id: string) => setMeta('logo', id);

/** The app's logo, as you chose it (synced across devices). */
export default function Logo({ className }: { className?: string }) {
  return <LogoArt id={useLogo()} className={className} />;
}

export function LogoPicker() {
  const current = useLogo() ?? 'path';
  return (
    <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
      {LOGOS.map((l) => (
        <button
          key={l.id}
          onClick={() => void setLogo(l.id)}
          aria-pressed={current === l.id}
          className={`flex flex-col items-center gap-1.5 rounded-2xl p-2 text-[11px] leading-tight transition ${current === l.id ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-950/40' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
        >
          <LogoArt id={l.id} className="h-11 w-11" />
          <span className="w-full break-words text-center">{l.name}</span>
        </button>
      ))}
    </div>
  );
}
