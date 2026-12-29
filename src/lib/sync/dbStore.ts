/**
 * Sync storage inside Claude (the artifact build): the same encrypted files the
 * GitHub version keeps in a repository, kept instead in your private space in
 * Claude's storage (data/users/<you>/…, which nobody else can read — not even
 * other people the app is shared with). No setup: Claude knows who you are.
 *
 * Each file is one small index document plus its text in ≤200 KB pieces:
 *   data/users/<you>/<file id>              { p: path, n: pieces }
 *   data/users/<you>/<file id>/c/<i>        { t: text piece }
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { cap, userId } from '../platform';

const HEX32 = /^[a-f0-9]{32}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const DATA_KEY = /^(log\/\d{13}-[a-z0-9]{6}|snap\/\d{13}-[a-z0-9]{6}\/(\d{1,4}|done))$/;
const SNAP_ID = /^\d{13}-[a-z0-9]{6}$/;
const MAX_BODY = 20_000_000;
const PIECE = 200_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const stamp = () => `${String(Date.now()).padStart(13, '0')}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class StoreError extends Error {
  constructor(message: string, public offline = false) {
    super(message);
  }
}

async function space(): Promise<{ db: any; base: string }> {
  const db = cap('db');
  const id = await userId();
  if (!db || !id) throw new StoreError('Sync needs you to be signed in to Claude.', true);
  return { db, base: `data/users/${id}` };
}

/** Retries Claude's storage briefly when it's busy or the connection blips. */
async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'quota_exceeded') throw new StoreError('Your synced copy is full (Claude allows about 100 MB). Delete old Anki decks or questions you no longer need.');
      if ((code === 'unavailable' || code === 'resource_exhausted') && i < 5) {
        await new Promise((r) => setTimeout(r, 500 * 2 ** i + Math.random() * 300));
        continue;
      }
      throw new StoreError(code === 'revoked' || code === 'not_granted' ? 'Sync isn’t available in this view.' : 'Sync failed — it will try again shortly.', code === 'unavailable');
    }
  }
}

const fid = (path: string) => path.replace(/\//g, ':');

async function readFile(s: { db: any; base: string }, path: string): Promise<string | null> {
  const ref = s.db.doc(`${s.base}/${fid(path)}`);
  const snap = await retry(() => ref.get());
  if (!(snap as any).exists) return null;
  const n = Number((snap as any).data()?.n ?? 0);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = await retry(() => ref.collection('c').doc(String(i)).get());
    if (!(p as any).exists) return null; // still being written by another device
    parts.push(String((p as any).data()?.t ?? ''));
  }
  return parts.join('');
}

async function writeFile(s: { db: any; base: string }, path: string, text: string) {
  const ref = s.db.doc(`${s.base}/${fid(path)}`);
  const n = Math.max(1, Math.ceil(text.length / PIECE));
  // pieces first, then the index: a file only "exists" once it's complete
  for (let i = 0; i < n; i++) {
    const t = text.slice(i * PIECE, (i + 1) * PIECE);
    await retry(() => ref.collection('c').doc(String(i)).set({ t }));
  }
  await retry(() => ref.set({ p: path, n, at: Date.now() }));
}

async function deleteFile(s: { db: any; base: string }, path: string, n?: number) {
  const ref = s.db.doc(`${s.base}/${fid(path)}`);
  if (n === undefined) {
    const snap = await retry(() => ref.get());
    if (!(snap as any).exists) return;
    n = Number((snap as any).data()?.n ?? 0);
  }
  await retry(() => ref.delete());
  for (let i = 0; i < n; i++) await retry(() => ref.collection('c').doc(String(i)).delete());
}

async function listFiles(s: { db: any; base: string }, prefix: string): Promise<{ p: string; n: number }[]> {
  const q = await retry(() => s.db.collection(s.base).get());
  return ((q as any).docs as any[])
    .map((d) => d.data() as { p?: string; n?: number })
    .filter((d): d is { p: string; n: number } => typeof d?.p === 'string' && d.p.startsWith(prefix));
}

export async function handle(creds: { vault: string; auth: string }, action: string, params: Record<string, string> = {}, body?: string): Promise<Response> {
  const { vault, auth } = creds;
  if (!HEX32.test(vault) || !HEX64.test(auth)) return json({ error: 'bad-credentials' }, 400);
  const s = await space();
  const root = `vaults/${vault}`;
  const metaPath = `${root}/meta.json`;
  const authHash = await sha256(auth);
  const metaText = await readFile(s, metaPath);
  const meta = metaText ? (JSON.parse(metaText) as { authHash: string }) : null;

  if (action === 'hello') {
    if (!meta) {
      if (params.create !== '1') return json({ error: 'no-vault' }, 404);
      await writeFile(s, metaPath, JSON.stringify({ authHash, created: Date.now() }));
      return json({ ok: true, created: true });
    }
    if (meta.authHash !== authHash) return json({ error: 'forbidden' }, 403);
    return json({ ok: true, created: false });
  }
  if (!meta) return json({ error: 'no-vault' }, 404);
  if (meta.authHash !== authHash) return json({ error: 'forbidden' }, 403);
  const prefix = `${root}/d/`;

  switch (action) {
    case 'list': {
      const keys = (await listFiles(s, prefix)).map((f) => f.p.slice(prefix.length)).sort();
      return json({ keys });
    }
    case 'get': {
      const key = params.key ?? '';
      if (!DATA_KEY.test(key)) return json({ error: 'bad-key' }, 400);
      const text = await readFile(s, prefix + key);
      return text === null ? json({ error: 'not-found' }, 404) : new Response(text, { headers: { 'content-type': 'text/plain' } });
    }
    case 'put': {
      if (!body || body.length > MAX_BODY) return json({ error: 'too-large' }, 413);
      let key: string;
      if (params.kind === 'log') key = `log/${stamp()}`;
      else if (params.kind === 'snap') {
        let id = params.snap ?? '';
        const part = params.part ?? '';
        if (!/^\d{1,4}$/.test(part)) return json({ error: 'bad-part' }, 400);
        if (part === '0' && !id) id = stamp();
        if (!SNAP_ID.test(id)) return json({ error: 'bad-snap' }, 400);
        key = `snap/${id}/${part}`;
      } else if (params.kind === 'snapdone') {
        if (!SNAP_ID.test(params.snap ?? '')) return json({ error: 'bad-snap' }, 400);
        key = `snap/${params.snap}/done`;
      } else return json({ error: 'bad-kind' }, 400);
      await writeFile(s, prefix + key, body);
      return json({ ok: true, key });
    }
    case 'delete': {
      const { keys } = JSON.parse(body || '{}') as { keys?: string[] };
      if (!Array.isArray(keys) || keys.length > 2000 || !keys.every((k) => typeof k === 'string' && DATA_KEY.test(k))) return json({ error: 'bad-keys' }, 400);
      const existing = new Map((await listFiles(s, prefix)).map((f) => [f.p, f.n]));
      let deleted = 0;
      for (const k of keys) {
        const p = prefix + k;
        if (!existing.has(p)) continue;
        await deleteFile(s, p, existing.get(p));
        deleted++;
      }
      return json({ ok: true, deleted });
    }
    case 'erase': {
      for (const f of await listFiles(s, `${root}/`)) await deleteFile(s, f.p, f.n);
      return json({ ok: true });
    }
    default:
      return json({ error: 'bad-action' }, 400);
  }
}
