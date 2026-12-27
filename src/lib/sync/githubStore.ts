/**
 * Sync storage in your own private GitHub repository (replaces the old sync server).
 *
 * Everything here is already encrypted on the device; GitHub only stores the
 * ciphertext. Same layout and rules the old server used:
 *   vaults/<vault>/meta.json             { authHash, created }
 *   vaults/<vault>/d/log/<ts>-<rand>     an encrypted batch of changed records
 *   vaults/<vault>/d/snap/<id>/<part>    an encrypted full snapshot, in parts
 *   vaults/<vault>/d/snap/<id>/done      marks a complete snapshot
 * Answers come back as Response objects shaped like the old server's.
 */
import { getGithub, gh, GithubError } from '../github';

const HEX32 = /^[a-f0-9]{32}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const DATA_KEY = /^(log\/\d{13}-[a-z0-9]{6}|snap\/\d{13}-[a-z0-9]{6}\/(\d{1,4}|done))$/;
const SNAP_ID = /^\d{13}-[a-z0-9]{6}$/;
const MAX_BODY = 20_000_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const stamp = () => `${String(Date.now()).padStart(13, '0')}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Repo {
  token: string;
  name: string; // owner/name
  branch: string;
}

let repoCache: { key: string; repo: Repo } | null = null;

async function repo(): Promise<Repo> {
  const c = await getGithub();
  if (!c?.token || !c.dataRepo) throw new GithubError('Connect GitHub first (Settings → GitHub).', 0);
  const key = `${c.token.slice(-8)}:${c.dataRepo}`;
  if (repoCache?.key === key) return repoCache.repo;
  let info: { default_branch: string; private: boolean };
  try {
    info = await gh(c.token, `/repos/${c.dataRepo}`);
  } catch (e) {
    if (e instanceof GithubError && (e.status === 404 || e.status === 403))
      throw new GithubError(`Can’t find your sync repository “${c.dataRepo}”. Create it (private) and give your token access to it — see Settings → GitHub.`, e.status);
    throw e;
  }
  if (!info.private) throw new GithubError(`“${c.dataRepo}” is public. For your privacy, sync only uses a private repository — make it private in its GitHub settings.`, 0);
  const r = { token: c.token, name: c.dataRepo, branch: info.default_branch || 'main' };
  repoCache = { key, repo: r };
  return r;
}

const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

async function readFile(r: Repo, path: string): Promise<string | null> {
  try {
    return await gh<string>(r.token, `/repos/${r.name}/contents/${enc(path)}?ref=${encodeURIComponent(r.branch)}`, { raw: true });
  } catch (e) {
    if (e instanceof GithubError && e.status === 404) return null;
    throw e;
  }
}

async function headSha(r: Repo): Promise<string | null> {
  try {
    const ref = await gh<{ object: { sha: string } }>(r.token, `/repos/${r.name}/git/ref/heads/${encodeURIComponent(r.branch)}`);
    return ref.object.sha;
  } catch (e) {
    if (e instanceof GithubError && (e.status === 404 || e.status === 409)) return null; // empty repository
    throw e;
  }
}

/** All file paths under a folder. */
async function listFiles(r: Repo, prefix: string): Promise<string[]> {
  const sha = await headSha(r);
  if (!sha) return [];
  const t = await gh<{ tree: { path: string; type: string }[]; truncated: boolean }>(r.token, `/repos/${r.name}/git/trees/${sha}?recursive=1`);
  return t.tree.filter((x) => x.type === 'blob' && x.path.startsWith(prefix)).map((x) => x.path);
}

/** One commit that adds/replaces and deletes files. Retries if another device committed at the same moment. */
async function commit(r: Repo, adds: { path: string; content: string }[], deletes: string[], message: string) {
  for (let attempt = 0; ; attempt++) {
    let parent = await headSha(r);
    if (!parent) {
      // a brand-new empty repository: the contents API can make the first commit
      await gh(r.token, `/repos/${r.name}/contents/README.md`, {
        method: 'PUT',
        body: { message: 'Start Derm Path sync storage', content: btoa('Encrypted Derm Path sync data. Do not edit by hand.\n'), branch: r.branch },
      });
      parent = await headSha(r);
      if (!parent) throw new GithubError('Could not start the sync repository.', 0);
    }
    const base = await gh<{ tree: { sha: string } }>(r.token, `/repos/${r.name}/git/commits/${parent}`);
    const tree: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = [];
    for (const a of adds) {
      const blob = await gh<{ sha: string }>(r.token, `/repos/${r.name}/git/blobs`, { method: 'POST', body: { content: a.content, encoding: 'utf-8' } });
      tree.push({ path: a.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const d of deletes) tree.push({ path: d, mode: '100644', type: 'blob', sha: null });
    const t = await gh<{ sha: string }>(r.token, `/repos/${r.name}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
    const c = await gh<{ sha: string }>(r.token, `/repos/${r.name}/git/commits`, { method: 'POST', body: { message, tree: t.sha, parents: [parent] } });
    try {
      await gh(r.token, `/repos/${r.name}/git/refs/heads/${encodeURIComponent(r.branch)}`, { method: 'PATCH', body: { sha: c.sha, force: false } });
      return;
    } catch (e) {
      // 422: the branch moved (another device synced) — rebuild on top of it
      if (!(e instanceof GithubError && e.status === 422) || attempt >= 4) throw e;
      await new Promise((res) => setTimeout(res, 400 * (attempt + 1) + Math.random() * 400));
    }
  }
}

export async function handle(
  creds: { vault: string; auth: string },
  action: string,
  params: Record<string, string> = {},
  body?: string,
): Promise<Response> {
  const { vault, auth } = creds;
  if (!HEX32.test(vault) || !HEX64.test(auth)) return json({ error: 'bad-credentials' }, 400);
  const r = await repo();
  const root = `vaults/${vault}`;
  const metaPath = `${root}/meta.json`;
  const authHash = await sha256(auth);
  const metaText = await readFile(r, metaPath);
  const meta = metaText ? (JSON.parse(metaText) as { authHash: string }) : null;

  if (action === 'hello') {
    if (!meta) {
      if (params.create !== '1') return json({ error: 'no-vault' }, 404);
      await commit(r, [{ path: metaPath, content: JSON.stringify({ authHash, created: Date.now() }) }], [], 'Create sync vault');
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
      const keys = (await listFiles(r, prefix)).map((p) => p.slice(prefix.length)).sort();
      return json({ keys });
    }
    case 'get': {
      const key = params.key ?? '';
      if (!DATA_KEY.test(key)) return json({ error: 'bad-key' }, 400);
      const text = await readFile(r, prefix + key);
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
      await commit(r, [{ path: prefix + key, content: body }], [], `Sync ${key.split('/')[0]}`);
      return json({ ok: true, key });
    }
    case 'delete': {
      const { keys } = JSON.parse(body || '{}') as { keys?: string[] };
      if (!Array.isArray(keys) || keys.length > 2000 || !keys.every((k) => typeof k === 'string' && DATA_KEY.test(k))) return json({ error: 'bad-keys' }, 400);
      const existing = new Set(await listFiles(r, prefix));
      const del = keys.map((k) => prefix + k).filter((p) => existing.has(p));
      if (del.length) await commit(r, [], del, `Tidy ${del.length} old sync files`);
      return json({ ok: true, deleted: del.length });
    }
    case 'erase': {
      const all = await listFiles(r, `${root}/`);
      if (all.length) await commit(r, [], all, 'Erase synced copy');
      return json({ ok: true });
    }
    default:
      return json({ error: 'bad-action' }, 400);
  }
}
