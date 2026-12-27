/**
 * Talks to GitHub straight from the app with your own access token (stored on
 * this device only). Used for "Comment to Claude" (comments on the app's inbox
 * pull request) and for encrypted sync (files in your private data repository).
 */
import { db } from '../db/db';

/** The app's own repository and the pull request that works as Claude's inbox. */
export const APP_REPO = (import.meta.env.VITE_APP_REPO as string | undefined) || 'shougalothmansch-jpg/Dermatology-';
export const INBOX_PR = Number(import.meta.env.VITE_INBOX_PR || 4);
export const DEFAULT_DATA_REPO = 'derm-path-data';

export interface GithubConn {
  id: 'github';
  token: string;
  login: string;
  /** "owner/name" of the private repository that holds encrypted sync files */
  dataRepo?: string;
  savedAt: string;
}

export async function getGithub(): Promise<GithubConn | null> {
  return ((await db.device.get('github')) as GithubConn | undefined) ?? null;
}

export async function setGithub(c: GithubConn | null) {
  if (c) await db.device.put(c as unknown as { id: string });
  else await db.device.delete('github');
  window.dispatchEvent(new CustomEvent('dermpath-github'));
}

export class GithubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** One GitHub REST call. `raw` returns the file bytes as text (for file contents). */
export async function gh<T = unknown>(token: string, path: string, opts: { method?: string; body?: unknown; raw?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new GithubError('Can’t reach GitHub — check your internet connection.', 0);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    const msg =
      res.status === 401
        ? 'GitHub didn’t accept your token (it may have expired). Replace it in Settings → GitHub.'
        : res.status === 403 && /rate limit/i.test(data.message ?? '')
          ? 'GitHub is limiting requests for a few minutes — try again shortly.'
          : res.status === 403 || res.status === 404
            ? `Your GitHub token can’t access this (${path.split('/').slice(1, 4).join('/')}). Check which repositories and permissions it has.`
            : data.message || `GitHub said ${res.status}`;
    throw new GithubError(msg, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (opts.raw ? await res.text() : await res.json()) as T;
}

/** Checks a token and saves it on this device. */
export async function connectGithub(token: string, dataRepo?: string): Promise<GithubConn> {
  const t = token.trim();
  const me = await gh<{ login: string }>(t, '/user');
  // the inbox lives in the app's repository: the token needs to be able to comment there
  await gh(t, `/repos/${APP_REPO}`).catch(() => {
    throw new Error(`This token can’t see ${APP_REPO}. Give it access to that repository.`);
  });
  const conn: GithubConn = { id: 'github', token: t, login: me.login, dataRepo: dataRepo?.trim() || `${me.login}/${DEFAULT_DATA_REPO}`, savedAt: new Date().toISOString() };
  await setGithub(conn);
  return conn;
}

/** Whether the sync repository exists, is private, and this token can write to it. */
export async function checkDataRepo(c: GithubConn): Promise<'ok' | 'missing' | 'public' | 'readonly'> {
  try {
    const r = await gh<{ private: boolean; permissions?: { push?: boolean } }>(c.token, `/repos/${c.dataRepo}`);
    if (!r.private) return 'public';
    if (r.permissions && r.permissions.push === false) return 'readonly';
    return 'ok';
  } catch {
    return 'missing';
  }
}

/** "owner/name", accepting a full github.com URL or a bare name. */
export function normalizeRepo(input: string, login: string): string {
  const s = input.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  return s.includes('/') ? s : `${login}/${s || DEFAULT_DATA_REPO}`;
}
