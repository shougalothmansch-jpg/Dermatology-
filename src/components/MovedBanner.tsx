import { useState } from 'react';
import { downloadBlob, todayStr } from '../lib/utils';
import { toast } from './Toast';

/** Shown only on the old copy of the app (built with VITE_MOVED_TO): helps move everything to the new address. */
const NEW_URL = (import.meta.env.VITE_MOVED_TO as string | undefined) ?? '';

export default function MovedBanner() {
  const [work, setWork] = useState<string | null>(null);
  if (!NEW_URL) return null;

  const backup = async () => {
    setWork('Preparing…');
    try {
      const { exportFull, FULL_EXT } = await import('../db/fullBackup');
      const blob = await exportFull(setWork);
      setWork('Ready — choose “Save to Files”');
      await downloadBlob(`derm-path-full-${todayStr()}${FULL_EXT}`, blob);
    } catch (e) {
      toast(e instanceof Error ? `Backup failed: ${e.message}` : 'Backup failed');
    } finally {
      setWork(null);
    }
  };

  return (
    <div className="no-print mb-4 rounded-xl border-2 border-brand-500 bg-brand-50 p-4 text-sm text-brand-950 dark:bg-brand-950 dark:text-brand-50">
      <p className="text-base font-semibold">Derm Path has moved to GitHub</p>
      <p className="mt-1">This old copy will stop getting updates. Move your data in three steps:</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>
          <button className="btn-primary btn-sm" disabled={!!work} onClick={backup}>
            Save a full backup
          </button>{' '}
          (includes your textbooks and Anki images) → <b>Save to Files</b>.
          {work && <span className="mt-1 block text-xs">⏳ {work}</span>}
        </li>
        <li>
          Open{' '}
          <a className="font-semibold underline" href={NEW_URL} target="_blank" rel="noreferrer">
            {NEW_URL.replace(/^https:\/\//, '')}
          </a>{' '}
          in Safari → Share → <b>Add to Home Screen</b>.
        </li>
        <li>
          In the new app: <b>Settings → Import backup…</b> and pick the file. Then delete this old icon.
        </li>
      </ol>
    </div>
  );
}
