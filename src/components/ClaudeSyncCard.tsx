import { useEffect, useState } from 'react';
import { Card } from './ui';
import { toast } from './Toast';
import { formatDateTime } from '../lib/utils';
import type { SyncStatus } from '../lib/sync/engine';

/** Inside Claude: sync is automatic — this only shows how it's going. */
export default function ClaudeSyncCard() {
  const [s, setS] = useState<SyncStatus | null>(null);
  useEffect(() => {
    let off: (() => void) | undefined;
    void import('../lib/sync/engine').then((m) => {
      off = m.onSyncStatus(setS);
      void m.refreshStatus();
    });
    return () => off?.();
  }, []);
  if (!s) return null;
  return (
    <Card title="Sync">
      <p className="text-sm">
        {s.enabled ? (
          <>
            <span className="text-emerald-700 dark:text-emerald-400">✓ On</span> — your study data follows you to every device where you open Derm Path in Claude.{' '}
            <span className="muted">{s.running ? s.message ?? 'Syncing…' : s.lastSync ? `Last synced ${formatDateTime(s.lastSync)}.` : ''}</span>
          </>
        ) : (
          <span className="muted">{s.message ?? 'Starting…'}</span>
        )}
      </p>
      {s.lastError && !s.running && <p className="mt-2 text-sm text-rose-600">{s.lastError}</p>}
      <p className="muted mt-2 text-xs">Kept privately in your Claude account and encrypted. Textbook PDFs are kept in Claude too and download to each device by themselves. Anki images stay on the device you imported them on.</p>
      {s.enabled && (
        <button
          className="btn-secondary btn-sm mt-3"
          disabled={s.running}
          onClick={() => void import('../lib/sync/engine').then((m) => m.syncNow().then(() => toast('Synced')).catch(() => undefined))}
        >
          {s.running ? 'Syncing…' : 'Sync now'}
        </button>
      )}
    </Card>
  );
}
