/**
 * "Comment to Claude": receives change requests made with the in-app comment
 * tool and posts them to an inbox pull request on GitHub, which wakes the
 * Claude Code session watching it.
 *
 * Environment (set on the Netlify site):
 *   FEEDBACK_CODE   connection code typed once on each device
 *   FEEDBACK_ADMIN  secret used by Claude to read comments and set their status
 *   FEEDBACK_REPO   "owner/repo"
 *   FEEDBACK_PR     inbox pull request number
 *   GITHUB_API      optional, for tests (defaults to https://api.github.com)
 *
 * Blobs store "derm-feedback":
 *   config/github   { token, login }   GitHub token entered once in the app
 *   c/<id>          one comment record
 */
import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const config = { path: '/api/feedback' };

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length > 0 && createHash('sha256').update(a).digest('hex') === createHash('sha256').update(b).digest('hex');
const newId = () => `${String(Date.now()).padStart(13, '0')}-${randomBytes(3).toString('hex')}`;
const clip = (s, n) => String(s ?? '').slice(0, n);
const noPing = (s) => s.replace(/@(?=[A-Za-z0-9])/g, '@​'); // don't notify GitHub users named in a note

function env(name) {
  return (globalThis.Netlify?.env?.get?.(name) ?? process.env[name] ?? '').trim();
}

async function github(path, token, init = {}) {
  const res = await fetch(`${env('GITHUB_API') || 'https://api.github.com'}${path}`, {
    ...init,
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', authorization: `Bearer ${token}`, 'user-agent': 'derm-path-feedback', ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

function commentBody(c) {
  const quoted = noPing(c.note).split('\n').map((l) => `> ${l}`).join('\n');
  const el = c.element ?? {};
  const where = [el.kind && el.label ? `${el.kind} “${noPing(el.label)}”` : el.kind || 'area', el.context ? `in “${noPing(el.context)}”` : ''].filter(Boolean).join(' ');
  return [
    `💬 **Derm Path comment** <!-- derm-feedback:${c.id} -->`,
    '',
    `**Page:** ${noPing(c.page || 'Unknown')} — \`${c.route || '/'}\``,
    `**Tapped:** ${where}`,
    el.path ? `**Element path:** \`${el.path}\`` : '',
    '',
    '**Change requested:**',
    quoted,
    '',
    `<sub>Sent from ${noPing(c.device || 'a device')} · ${c.viewport || ''} · app version ${c.version || '?'} · comment id \`${c.id}\`</sub>`,
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
}

export async function handle(req, store) {
  const url = new URL(req.url);
  const a = url.searchParams.get('a') ?? '';
  const CODE = env('FEEDBACK_CODE');
  const ADMIN = env('FEEDBACK_ADMIN');
  const REPO = env('FEEDBACK_REPO');
  const PR = env('FEEDBACK_PR');
  if (!CODE || !ADMIN) return json({ error: 'not-configured' }, 503);

  // ---- Claude's side ----
  if (a.startsWith('admin-')) {
    if (!same(req.headers.get('x-admin') ?? '', ADMIN)) return json({ error: 'forbidden' }, 403);
    if (a === 'admin-get') {
      const c = await store.get(`c/${url.searchParams.get('id') ?? ''}`, { type: 'json' });
      return c ? json(c) : json({ error: 'not-found' }, 404);
    }
    if (a === 'admin-update' && req.method === 'POST') {
      const { id, status, reply } = JSON.parse((await req.text()) || '{}');
      const c = await store.get(`c/${id}`, { type: 'json' });
      if (!c) return json({ error: 'not-found' }, 404);
      if (!['sent', 'working', 'done', 'declined'].includes(status)) return json({ error: 'bad-status' }, 400);
      const next = { ...c, status, reply: clip(reply ?? c.reply ?? '', 2000), updatedAt: new Date().toISOString() };
      await store.setJSON(`c/${id}`, next);
      return json(next);
    }
    return json({ error: 'bad-action' }, 400);
  }

  // ---- the app's side: needs the connection code ----
  if (!same(req.headers.get('x-code') ?? '', CODE)) return json({ error: 'bad-code' }, 403);

  if (a === 'status') {
    const gh = await store.get('config/github', { type: 'json' });
    return json({ ok: true, github: gh ? { login: gh.login } : null, inbox: REPO && PR ? `https://github.com/${REPO}/pull/${PR}` : null });
  }

  if (a === 'connect' && req.method === 'POST') {
    const { token } = JSON.parse((await req.text()) || '{}');
    if (typeof token !== 'string' || token.length < 20 || token.length > 300) return json({ error: 'bad-token' }, 400);
    const me = await github('/user', token);
    if (!me.ok) return json({ error: 'github-rejected', detail: `GitHub said ${me.status}` }, 400);
    const repo = await github(`/repos/${REPO}`, token);
    if (!repo.ok) return json({ error: 'github-no-repo', detail: `This token can't see ${REPO}` }, 400);
    await store.setJSON('config/github', { token, login: me.body.login, savedAt: new Date().toISOString() });
    return json({ ok: true, login: me.body.login });
  }

  if (a === 'send' && req.method === 'POST') {
    const raw = await req.text();
    if (raw.length > 20000) return json({ error: 'too-large' }, 413);
    const b = JSON.parse(raw || '{}');
    const note = clip(b.note, 4000).trim();
    if (!note) return json({ error: 'empty' }, 400);
    const c = {
      id: newId(),
      at: new Date().toISOString(),
      note,
      route: clip(b.route, 300),
      page: clip(b.page, 200),
      element: b.element && typeof b.element === 'object' ? { kind: clip(b.element.kind, 40), label: clip(b.element.label, 200), context: clip(b.element.context, 200), path: clip(b.element.path, 400) } : null,
      device: clip(b.device, 60),
      viewport: clip(b.viewport, 30),
      version: clip(b.version, 60),
      status: 'sent',
    };
    await store.setJSON(`c/${c.id}`, c);
    const gh = await store.get('config/github', { type: 'json' });
    if (!gh) return json({ ...c, delivery: 'saved-only', detail: 'GitHub is not connected yet' });
    const post = await github(`/repos/${REPO}/issues/${PR}/comments`, gh.token, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body: commentBody(c) }) });
    const saved = post.ok ? { ...c, githubCommentId: post.body.id } : { ...c, deliveryError: `GitHub said ${post.status}` };
    await store.setJSON(`c/${c.id}`, saved);
    return json({ ...saved, delivery: post.ok ? 'posted' : 'failed' }, post.ok ? 200 : 502);
  }

  if (a === 'list') {
    const { blobs } = await store.list({ prefix: 'c/' });
    const latest = blobs.map((x) => x.key).sort().reverse().slice(0, 40);
    const items = (await Promise.all(latest.map((k) => store.get(k, { type: 'json' })))).filter(Boolean);
    return json({ items });
  }

  return json({ error: 'bad-action' }, 400);
}

export default async (req) => {
  try {
    return await handle(req, getStore({ name: 'derm-feedback', consistency: 'strong' }));
  } catch (e) {
    console.error(e);
    return json({ error: 'server', detail: `${e?.name ?? 'Error'}: ${String(e?.message ?? e).slice(0, 300)}` }, 500);
  }
};
