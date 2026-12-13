import { useEffect, useState } from 'react';
import { Card, Field } from './ui';
import { toast } from './Toast';
import CommentList from './CommentList';

/** Settings → connect this device to "Comment to Claude". */
export default function FeedbackCard() {
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [codeInput, setCodeInput] = useState('');
  const [token, setToken] = useState('');
  const [github, setGithub] = useState<{ login: string } | null | undefined>(undefined);
  const [inbox, setInbox] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async (c: string | null) => {
    if (!c) return setGithub(undefined);
    try {
      const m = await import('../lib/feedback');
      const s = await m.feedbackStatus(c);
      setGithub(s.github);
      setInbox(s.inbox);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check the connection');
    }
  };

  useEffect(() => {
    import('../lib/feedback').then(async (m) => {
      const c = await m.getCode();
      setCode(c);
      void refresh(c);
    });
  }, []);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const m = await import('../lib/feedback');
      const c = (code ?? codeInput).trim().toUpperCase();
      await m.feedbackStatus(c); // checks the code
      if (token.trim()) {
        const r = await m.connectGithub(c, token.trim());
        toast(`Connected to GitHub as ${r.login}`);
      }
      await m.setCode(c);
      setCode(c);
      setToken('');
      await refresh(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect');
    } finally {
      setBusy(false);
    }
  };

  if (code === undefined) return null;

  return (
    <Card title="Comment to Claude">
      <div className="space-y-3 text-sm">
        <p className="muted">
          Tap <b>💬</b> on any page, tap the part you want changed and describe it. Your comment goes straight to Claude Code, which makes the change and publishes it to the app.
        </p>

        {code && github ? (
          <>
            <p>
              ✓ This device is connected. Comments are delivered via GitHub as <b>{github.login}</b>
              {inbox && (
                <>
                  {' '}
                  (<a href={inbox} target="_blank" rel="noreferrer" className="text-brand-700 underline dark:text-brand-300">inbox</a>)
                </>
              )}
              .
            </p>
            <details>
              <summary className="cursor-pointer text-xs text-slate-500">Replace GitHub token</summary>
              <div className="mt-2 space-y-2">
                <input className="input" type="password" autoComplete="off" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
                <button className="btn-secondary btn-sm" disabled={!token.trim() || busy} onClick={connect}>Save new token</button>
              </div>
            </details>
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="label">My comments & Claude's replies</div>
              <CommentList maxHeight="60vh" />
            </div>
            <button
              className="btn-ghost btn-sm text-rose-600"
              onClick={async () => {
                const m = await import('../lib/feedback');
                await m.setCode(null);
                setCode(null);
                setGithub(undefined);
              }}
            >
              Disconnect this device
            </button>
          </>
        ) : (
          <>
            {!code && (
              <Field label="Connection code" hint="Claude gives you this code in your chat.">
                <input className="input font-mono uppercase" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="DERM-XXXX-XXXX" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} />
              </Field>
            )}
            {(github === null || !code) && (
              <Field
                label="GitHub access token"
                hint={
                  <>
                    Needed once (your other devices only need the code). Create a{' '}
                    <a className="underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                      fine-grained token
                    </a>{' '}
                    with access to only the <b>Dermatology-</b> repository, and <b>Pull requests</b> and <b>Issues</b> set to <b>Read and write</b>. It's stored on your Netlify site, not in this app.
                  </>
                }
              >
                <input className="input" type="password" autoComplete="off" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
              </Field>
            )}
            {error && <p className="text-rose-600">{error}</p>}
            <button className="btn-primary" disabled={busy || (!code && !codeInput.trim())} onClick={connect}>
              {busy ? 'Connecting…' : 'Connect'}
            </button>
          </>
        )}
      </div>
    </Card>
  );
}
