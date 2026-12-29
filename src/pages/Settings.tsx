import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta, setMeta, TABLE_NAMES } from '../db/db';
import { DEFAULT_NEW_PER_DAY } from '../lib/queue';
import { formatBytes } from './study/BookFiles';
import SyncCard from '../components/SyncCard';
import GithubCard from '../components/GithubCard';
import ClaudeSyncCard from '../components/ClaudeSyncCard';
import { LogoPicker } from '../components/Logo';
import { setDisplayName, useDisplayName } from '../components/DailyQuote';
import { IN_ARTIFACT } from '../lib/platform';
import { exportAll, importAll, resetAll, validateBackup, type BackupFile } from '../db/backup';
import { Card, ConfirmDialog, Field, PageHeader } from '../components/ui';
import { toast } from '../components/Toast';
import { useAiEnabled, useApiKey, useTheme } from '../lib/settings';
import { downloadBlob, downloadFile, formatDateTime, todayStr } from '../lib/utils';

export default function Settings() {
  const [theme, setTheme] = useTheme();
  const [aiEnabled, setAiEnabled] = useAiEnabled();
  const [apiKey, setApiKey] = useApiKey();
  const [keyDraft, setKeyDraft] = useState('');
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingFull, setPendingFull] = useState<File | null>(null);
  const [work, setWork] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const newPerDay = useLiveQuery(() => getMeta<number>('newPerDay', DEFAULT_NEW_PER_DAY), []);
  const storage = useLiveQuery(async () => {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    const [pdfs, images] = await Promise.all([db.pdfs.count(), db.media.count()]);
    return { usage: est?.usage ?? 0, quota: est?.quota ?? 0, persisted: !!persisted, pdfs, images };
  }, []);
  const counts = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    for (const t of TABLE_NAMES) out[t] = await db.table(t).count();
    return out;
  }, []);

  const checkForUpdate = async () => {
    toast('Checking…');
    const m = await import('../lib/update');
    const latest = await m.latestVersion();
    if (!latest) return toast('Couldn’t check — are you online?');
    if (latest === __APP_VERSION__) return toast('You have the latest version');
    toast(`Updating to ${latest.split('·').pop()?.trim()}…`);
    await m.updateNow();
  };

  const doExport = async () => {
    const backup = await exportAll();
    await downloadFile(`derm-path-backup-${todayStr()}.json`, JSON.stringify(backup, null, 2));
    toast('Backup ready');
  };

  const doExportFull = async () => {
    setWork('Preparing…');
    try {
      const { exportFull, FULL_EXT } = await import('../db/fullBackup');
      const blob = await exportFull(setWork);
      setWork(`Ready (${formatBytes(blob.size)}) — choose where to save it`);
      await downloadBlob(`derm-path-full-${todayStr()}${FULL_EXT}`, blob);
      toast('Full backup ready');
    } catch (e) {
      toast(e instanceof Error ? `Full backup failed: ${e.message}` : 'Full backup failed');
    } finally {
      setWork(null);
    }
  };

  const onFile = async (f: File | undefined) => {
    setImportError(null);
    if (!f) return;
    if (/\.(dermpath|zip)$/i.test(f.name)) {
      setPendingFull(f);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    try {
      const parsed = JSON.parse(await f.text());
      setPending(validateBackup(parsed));
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not read file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={`Version ${__APP_VERSION__}`} title="Settings" />

      {IN_ARTIFACT ? (
        <ClaudeSyncCard />
      ) : (
        <>
          <GithubCard />
          <SyncCard />
        </>
      )}


      <Card title="Study">
        <Field label="New cards per day" hint="How many never-studied questions and Anki cards join the “Due today” queue each day (like Anki's daily new-card limit).">
          <input
            type="number"
            min={0}
            max={9999}
            className="input w-32"
            value={newPerDay ?? ''}
            onChange={(e) => void setMeta('newPerDay', Math.max(0, Number(e.target.value) || 0))}
          />
        </Field>
      </Card>

      <Card title="Appearance">
        <div className="flex gap-2">
          {(['light', 'dark'] as const).map((t) => (
            <button key={t} className={theme === t ? 'btn-primary' : 'btn-secondary'} onClick={() => setTheme(t)}>
              {t === 'light' ? '☀ Light' : '☾ Dark'}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <span className="label mb-2 block">Logo</span>
          <LogoPicker />
        </div>
        <label className="mt-4 block text-sm">
          <span className="label mb-1 block">What the greeting calls you</span>
          <NameInput />
        </label>
      </Card>

      <Card title="Backup & restore">
        <p className="muted mb-4 text-sm">
          {IN_ARTIFACT ? 'Your study data and textbook PDFs are kept in your Claude account. Anki images stay on this device, so a full backup now and then keeps everything safe.' : 'All data lives only in this browser (IndexedDB). Export a backup regularly — clearing site data or switching browsers/devices will not carry it over.'}
        </p>
        {counts && (
          <div className="muted mb-4 text-xs">
            {counts.topics} topics · {counts.questions} questions · {counts.attempts} quiz answers · {counts.essays} essays · {counts.clubEntries} club entries · {counts.protocols} protocols
          </div>
        )}
        <p className="muted mb-4 text-xs">
          Backups include all your cards, questions, progress and source quotes, but <b>not</b> textbook PDFs or Anki images (too large). After restoring on a new device, add the PDFs again and re-import your Anki deck — your progress is kept.
        </p>
        {storage && (
          <p className="muted mb-4 text-xs">
            Storage used: {formatBytes(storage.usage)}
            {storage.quota ? ` of ${formatBytes(storage.quota)} available` : ''} · {storage.pdfs} PDFs · {storage.images} images ·{' '}
            {storage.persisted ? 'protected from automatic clearing' : 'may be cleared by the browser if space runs low — add the app to your Home Screen'}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={doExport}>Export all data (.json)</button>
          <button className="btn-secondary" disabled={!!work} onClick={doExportFull}>Full backup with textbooks & images</button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>Import backup…</button>
          <input ref={fileRef} type="file" accept="application/json,text/plain,.json,.dermpath,.zip,application/zip,application/octet-stream" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <p className="muted mt-2 text-xs">
          <b>Full backup</b> (.dermpath) also includes your textbook PDFs and Anki images — use it to move Derm Path to a new device or web address. It can be large; save it to Files or iCloud Drive.
        </p>
        {work && <p className="mt-3 rounded-lg bg-brand-50 p-2 text-sm text-brand-900 dark:bg-brand-950 dark:text-brand-100">⏳ {work}</p>}
        {importError && <p className="mt-3 text-sm text-rose-600">{importError}</p>}
        <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button className="btn-ghost text-rose-600" onClick={() => setConfirmReset(true)}>Reset all data…</button>
        </div>
      </Card>

      {IN_ARTIFACT ? (
        <Card title="Question drafting">
          <p className="muted text-sm">“Generate questions” asks Claude directly — no API key needed. It uses your own Claude plan’s usage.</p>
        </Card>
      ) : (
      <Card title="AI question drafting (optional)">
        <label className="mb-4 flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={aiEnabled} onChange={(e) => setAiEnabled(e.target.checked)} />
          Show the “Generate questions” button in the Question bank
        </label>
        {aiEnabled && (
          <div className="space-y-3">
            <Field
              label="Anthropic API key"
              hint="Stored only in this browser's localStorage (not in backups) and sent directly to api.anthropic.com. Anyone with access to this browser profile could read it — use a key with a spending limit."
            >
              <div className="flex gap-2">
                <input
                  type="password"
                  className="input"
                  autoComplete="off"
                  placeholder={apiKey ? `Saved (…${apiKey.slice(-4)})` : 'sk-ant-…'}
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                />
                <button
                  className="btn-primary"
                  disabled={!keyDraft.trim()}
                  onClick={() => {
                    setApiKey(keyDraft.trim());
                    setKeyDraft('');
                    toast('API key saved');
                  }}
                >
                  Save
                </button>
              </div>
            </Field>
            {apiKey && (
              <button className="btn-ghost btn-sm text-rose-600" onClick={() => { setApiKey(null); toast('API key removed'); }}>
                Remove saved key
              </button>
            )}
          </div>
        )}
      </Card>
      )}

      {!IN_ARTIFACT && (
      <Card title="App version">
        <p className="text-sm">
          You have version <b>{__APP_VERSION__}</b>.
        </p>
        <button className="btn-secondary mt-3" onClick={checkForUpdate}>Check for updates</button>
        <p className="muted mt-3 text-xs">
          Your data stays on this device. Textbook PDFs and Anki images are stored only here and are never uploaded. Works offline once loaded.
        </p>
      </Card>
      )}

      <ConfirmDialog
        open={!!pending}
        title="Replace all data?"
        danger
        confirmLabel="Replace with backup"
        message={
          pending && (
            <>
              <p>
                Backup from <b>{formatDateTime(pending.exportedAt)}</b> containing{' '}
                {Object.entries(pending.data).map(([k, v]) => `${v.length} ${k}`).join(', ')}.
              </p>
              <p className="mt-2 font-medium text-rose-600">All current data in this browser will be replaced. Export a backup first if unsure.</p>
            </>
          )
        }
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          try {
            await importAll(pending);
            toast('Backup restored');
          } catch (e) {
            setImportError(e instanceof Error ? e.message : 'Import failed.');
          }
        }}
      />
      <ConfirmDialog
        open={!!pendingFull}
        title="Restore full backup?"
        danger
        confirmLabel="Replace with backup"
        message={
          pendingFull && (
            <>
              <p>
                <b>{pendingFull.name}</b> ({formatBytes(pendingFull.size)}) — your data, textbook PDFs and Anki images.
              </p>
              <p className="mt-2 font-medium text-rose-600">Everything on this device will be replaced. Keep the app open until it finishes.</p>
            </>
          )
        }
        onClose={() => setPendingFull(null)}
        onConfirm={async () => {
          const f = pendingFull;
          if (!f) return;
          setWork('Opening backup…');
          try {
            const { importFull } = await import('../db/fullBackup');
            const r = await importFull(f, setWork);
            toast(`Restored — ${r.pdfs} textbooks and ${r.media} images. Textbook search rebuilds in the background.`);
          } catch (e) {
            setImportError(e instanceof Error ? e.message : 'Restore failed.');
          } finally {
            setWork(null);
          }
        }}
      />
      <ConfirmDialog
        open={confirmReset}
        title="Reset all data?"
        confirmLabel="Erase everything"
        message="This permanently erases every topic, question, Anki card and image, textbook PDF, essay, club entry and protocol, then restores the default syllabus. Export a backup first if you might need it."
        onClose={() => setConfirmReset(false)}
        onConfirm={async () => {
          await resetAll();
          toast('Data reset');
          window.location.reload();
        }}
      />
    </div>
  );
}

function NameInput() {
  const name = useDisplayName();
  if (name === undefined) return null;
  return <input className="input max-w-xs" defaultValue={name || 'Dr. Shoug'} onChange={(e) => void setDisplayName(e.target.value)} />;
}
