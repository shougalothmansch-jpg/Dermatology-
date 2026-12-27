import { useEffect, useState } from 'react';
import { Card, Field } from './ui';
import { toast } from './Toast';
import CommentList from './CommentList';
import { APP_REPO, connectGithub, DEFAULT_DATA_REPO, getGithub, INBOX_PR, normalizeRepo, setGithub, type GithubConn } from '../lib/github';

const NEW_REPO = `https://github.com/new?name=${DEFAULT_DATA_REPO}&visibility=private&description=${encodeURIComponent('Encrypted Derm Path sync data')}`;
const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new';

/**
 * Settings → GitHub: one token per device, kept on the device. It powers
 * "Comment to Claude" and encrypted sync (files in your private data repository).
 */
export default function GithubCard() {
  const [conn, setConn] = useState<GithubConn | null | undefined>(undefined);
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState(DEFAULT_DATA_REPO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const load = () =>
      getGithub().then((c) => {
        setConn(c);
        if (c?.dataRepo) setRepo(c.dataRepo);
      });
    void load();
    window.addEventListener('dermpath-github', load);
    return () => window.removeEventListener('dermpath-github', load);
  }, []);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const c = await connectGithub(token.trim() || conn?.token || '');
      const r = normalizeRepo(repo, c.login);
      await setGithub({ ...c, dataRepo: r });
      setToken('');
      setEditing(false);
      toast(`Connected to GitHub as ${c.login}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect');
    } finally {
      setBusy(false);
    }
  };

  if (conn === undefined) return null;

  return (
    <Card title="GitHub">
      <div className="space-y-3 text-sm">
        <p className="muted">
          Connect your GitHub account on this device to turn on <b>💬 Comment to Claude</b> (tap any part of the app, describe a change, and Claude Code makes it and publishes the update) and <b>encrypted sync</b> between your devices.
        </p>

        {conn && !editing ? (
          <>
            <p>
              ✓ Connected as <b>{conn.login}</b>. Sync data: <b>{conn.dataRepo}</b> ·{' '}
              <a className="text-brand-700 underline dark:text-brand-300" href={`https://github.com/${APP_REPO}/pull/${INBOX_PR}`} target="_blank" rel="noreferrer">
                comment inbox
              </a>
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary btn-sm" onClick={() => setEditing(true)}>
                Change token or repository
              </button>
              <button
                className="btn-ghost btn-sm text-rose-600"
                onClick={async () => {
                  await setGithub(null);
                  toast('GitHub disconnected on this device');
                }}
              >
                Disconnect this device
              </button>
            </div>
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="label">My comments & Claude’s replies</div>
              <CommentList maxHeight="60vh" />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <a className="font-medium text-brand-700 underline dark:text-brand-300" href={NEW_REPO} target="_blank" rel="noreferrer">
                  Create a private repository
                </a>{' '}
                called <b>{DEFAULT_DATA_REPO}</b> for your encrypted sync data (keep it <b>Private</b>). Only needed once, and only if you’ll use sync.
              </li>
              <li>
                <a className="font-medium text-brand-700 underline dark:text-brand-300" href={NEW_TOKEN} target="_blank" rel="noreferrer">
                  Create a fine-grained token
                </a>
                : Repository access → <b>Only select repositories</b> → <b>{APP_REPO.split('/')[1]}</b> and <b>{DEFAULT_DATA_REPO}</b>. Permissions → <b>Contents</b> and <b>Pull requests</b>: <b>Read and write</b>. Choose a long expiry.
              </li>
              <li>Paste it below. The token stays on this device; do the same on each of your devices (you can reuse the token).</li>
            </ol>
            <Field label="GitHub token">
              <input className="input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
            </Field>
            <Field label="Sync data repository" hint="Its name, or owner/name.">
              <input className="input" autoCapitalize="off" spellCheck={false} value={repo} onChange={(e) => setRepo(e.target.value)} />
            </Field>
            {error && <p className="text-rose-600">{error}</p>}
            <div className="flex gap-2">
              <button className="btn-primary" disabled={busy || (!token.trim() && !conn)} onClick={connect}>
                {busy ? 'Checking…' : 'Connect'}
              </button>
              {editing && (
                <button className="btn-ghost" onClick={() => setEditing(false)}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
