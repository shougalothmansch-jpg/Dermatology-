import { useEffect, useState, type ReactNode } from 'react';
import { Card } from './ui';
import { toast } from './Toast';
import CommentList from './CommentList';
import { APP_REPO, checkDataRepo, connectGithub, DEFAULT_DATA_REPO, getGithub, INBOX_PR, normalizeRepo, setGithub, type GithubConn } from '../lib/github';
import { cx } from '../lib/utils';

const NEW_REPO = `https://github.com/new?name=${DEFAULT_DATA_REPO}&visibility=private&description=${encodeURIComponent('Encrypted Derm Path sync data')}`;
// GitHub fills in the name, expiry and permissions from these; you only pick the two repositories
const NEW_TOKEN = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('Derm Path')}&description=${encodeURIComponent('Comments and encrypted sync for Derm Path')}&expires_in=366&contents=write&pull_requests=write`;

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      <span aria-hidden className="absolute left-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-slate-200 last:hidden dark:bg-slate-800" />
      <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium', done ? 'bg-emerald-600 text-white' : 'border border-slate-300 text-slate-500 dark:border-slate-700')}>{done ? '✓' : n}</span>
      <div className="min-w-0 flex-1 pt-1">
        <div className={cx('font-medium', done ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-900 dark:text-white')}>{title}</div>
        {!done && <div className="mt-1.5 space-y-2 text-sm text-slate-600 dark:text-slate-300">{children}</div>}
      </div>
    </li>
  );
}

/**
 * Settings → GitHub: one token per device, kept on the device. It powers
 * "Comment to Claude" and encrypted sync (files in your private data repository).
 */
export default function GithubCard() {
  const [conn, setConn] = useState<GithubConn | null | undefined>(undefined);
  const [repoState, setRepoState] = useState<'ok' | 'missing' | 'public' | 'readonly' | null>(null);
  const [token, setToken] = useState('');
  const [repoOpened, setRepoOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [repo, setRepo] = useState(DEFAULT_DATA_REPO);

  useEffect(() => {
    const load = () =>
      getGithub().then((c) => {
        setConn(c);
        if (c?.dataRepo) setRepo(c.dataRepo.split('/')[1] === DEFAULT_DATA_REPO ? DEFAULT_DATA_REPO : c.dataRepo);
        if (c) void checkDataRepo(c).then(setRepoState);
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
      const full = { ...c, dataRepo: normalizeRepo(repo, c.login) };
      await setGithub(full);
      setToken('');
      setEditing(false);
      toast(`Connected as ${c.login}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect');
    } finally {
      setBusy(false);
    }
  };

  if (conn === undefined) return null;
  const connected = !!conn && !editing;

  return (
    <Card title="Connect GitHub">
      <p className="muted -mt-1 mb-5 text-sm">
        One-time setup on each device. It turns on <b>Comment to Claude</b> and <b>encrypted sync</b> between your iPhone and Mac. Your token never leaves this device.
      </p>

      <ol>
        <Step n={1} done={repoState === 'ok'} title="Create your private sync space">
          <p>
            Opens GitHub with everything filled in — just tap <b>Create repository</b>. It must stay <b>Private</b>.
          </p>
          <a className="btn-secondary btn-sm" href={NEW_REPO} target="_blank" rel="noreferrer" onClick={() => setRepoOpened(true)}>
            Open GitHub ↗
          </a>
          {repoState === 'public' && <p className="text-rose-600">That repository is public — make it private in its GitHub settings.</p>}
          {repoState === 'missing' && connected && <p className="text-amber-700 dark:text-amber-400">Not found yet. After creating it, tap “Check again”.</p>}
          {repoState === 'readonly' && <p className="text-amber-700 dark:text-amber-400">Your token can’t write to it — in step 2, add <b>{DEFAULT_DATA_REPO}</b> to the token’s repositories.</p>}
          {connected && repoState !== 'ok' && (
            <button className="btn-ghost btn-sm" onClick={() => conn && checkDataRepo(conn).then(setRepoState)}>
              Check again
            </button>
          )}
          {!connected && repoOpened && <p className="muted text-xs">Done? Continue with step 2.</p>}
        </Step>

        <Step n={2} done={connected} title="Create a key for this app">
          <p>
            Opens GitHub with the name and permissions filled in. Under <b>Repository access</b> choose <b>Only select repositories</b> and pick <b>{APP_REPO.split('/')[1]}</b> and <b>{DEFAULT_DATA_REPO}</b>. Then tap <b>Generate token</b> and copy it.
          </p>
          <a className="btn-secondary btn-sm" href={NEW_TOKEN} target="_blank" rel="noreferrer">
            Open GitHub ↗
          </a>
          <div className="pt-1">
            <input className="input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Paste it here: github_pat_…" aria-label="GitHub token" value={token} onChange={(e) => setToken(e.target.value)} />
          </div>
          <details className="text-xs">
            <summary className="muted cursor-pointer">Using a different sync repository name?</summary>
            <input className="input mt-2" aria-label="Sync data repository" autoCapitalize="off" spellCheck={false} value={repo} onChange={(e) => setRepo(e.target.value)} />
          </details>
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
        </Step>

        <Step n={3} done={false} title={connected ? `Connected as ${conn.login}` : 'Turn on sync below'}>
          {connected ? (
            <>
              <p>Now turn on sync in the next card. On your other device, do steps 2–3 with the same token.</p>
              <div className="flex flex-wrap gap-2">
                <a className="btn-ghost btn-sm" href={`https://github.com/${APP_REPO}/pull/${INBOX_PR}`} target="_blank" rel="noreferrer">
                  Comment inbox ↗
                </a>
                <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>
                  Change token
                </button>
                <button
                  className="btn-ghost btn-sm text-rose-600"
                  onClick={async () => {
                    await setGithub(null);
                    setRepoState(null);
                    toast('GitHub disconnected on this device');
                  }}
                >
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <p>After connecting, choose a sync username and passphrase.</p>
          )}
        </Step>
      </ol>

      {connected && (
        <div className="mt-6 border-t border-slate-200/80 pt-5 dark:border-slate-800">
          <div className="label">My comments & Claude’s replies</div>
          <CommentList maxHeight="60vh" />
        </div>
      )}
    </Card>
  );
}
