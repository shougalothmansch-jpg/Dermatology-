import { db } from '../db/db';

const API = `${import.meta.env.BASE_URL}api/feedback`;

export interface FeedbackComment {
  id: string;
  at: string;
  note: string;
  route: string;
  page: string;
  element: { kind: string; label: string; context: string; path: string } | null;
  status: 'sent' | 'working' | 'done' | 'declined';
  reply?: string;
  updatedAt?: string;
  deliveryError?: string;
}

export async function getCode(): Promise<string | null> {
  const row = (await db.device.get('feedback')) as { code?: string } | undefined;
  return row?.code ?? null;
}
export async function setCode(code: string | null) {
  if (code) await db.device.put({ id: 'feedback', code });
  else await db.device.delete('feedback');
}

async function call<T>(action: string, opts: { code: string; method?: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}?a=${action}`, {
      method: opts.method ?? 'GET',
      headers: { 'x-code': opts.code, ...(opts.body ? { 'content-type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('Can’t reach the comment service — check your internet connection.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; detail?: string };
  if (!res.ok && res.status !== 502) {
    const msg =
      data.error === 'bad-code'
        ? 'That connection code isn’t right.'
        : data.error === 'github-rejected'
          ? 'GitHub didn’t accept that token. Check you copied all of it.'
          : data.error === 'github-no-repo'
            ? 'That token can’t access the Dermatology- repository. Give it access to that repository.'
            : data.error === 'not-configured'
              ? 'The comment service isn’t set up yet.'
              : data.detail || `Something went wrong (${data.error ?? res.status}).`;
    throw new Error(msg);
  }
  return data;
}

export const feedbackStatus = (code: string) => call<{ ok: true; github: { login: string } | null; inbox: string | null }>('status', { code });
export const connectGithub = (code: string, token: string) => call<{ ok: true; login: string }>('connect', { code, method: 'POST', body: { token } });
export const sendComment = (code: string, body: Record<string, unknown>) =>
  call<FeedbackComment & { delivery: 'posted' | 'saved-only' | 'failed'; detail?: string }>('send', { code, method: 'POST', body });
export const listComments = (code: string) => call<{ items: FeedbackComment[] }>('list', { code });

// ---------------------------------------------------------------------------
// describing what was tapped, so Claude can find it in the code
// ---------------------------------------------------------------------------

const KIND: Record<string, string> = {
  BUTTON: 'button', A: 'link', INPUT: 'input field', SELECT: 'dropdown', TEXTAREA: 'text box', H1: 'page title', H2: 'heading', H3: 'heading',
  IMG: 'image', CANVAS: 'image', LI: 'list item', P: 'text', LABEL: 'field', FIGURE: 'quote box', SECTION: 'card', NAV: 'navigation bar', HEADER: 'top bar', TABLE: 'table', SPAN: 'text', DIV: 'area',
};
const firstLine = (s: string | null | undefined, n = 90) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function describeElement(el: Element) {
  const target =
    el.closest('button, a, input, select, textarea, label, [role=button], h1, h2, h3, img, canvas, li, p, figure, table, nav, header') ??
    el.closest('section, .card') ??
    el;
  const h = target as HTMLElement;
  const input = target as HTMLInputElement;
  const label =
    h.getAttribute('aria-label') ||
    (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ? firstLine(target.closest('label')?.querySelector('.label, span')?.textContent) || input.placeholder || input.value : '') ||
    firstLine(h.innerText) ||
    (target as HTMLImageElement).alt ||
    '';
  const dialog = target.closest('[role=dialog]');
  const card = target.closest('section, .card, li, figure');
  const context =
    firstLine(dialog?.querySelector('h2')?.textContent) ||
    firstLine(card && card !== target ? card.querySelector('h2, h3, .font-semibold, .font-medium')?.textContent : '') ||
    firstLine(document.querySelector('main h1')?.textContent);
  // a short structural path (tag + position), from <main> or the dialog down to the element
  const parts: string[] = [];
  let cur: Element | null = target;
  while (cur && parts.length < 6 && cur.tagName !== 'MAIN' && cur.tagName !== 'BODY' && cur.getAttribute('role') !== 'dialog') {
    const parent: Element | null = cur.parentElement;
    const tag = cur.tagName.toLowerCase();
    const same = parent ? [...parent.children].filter((c) => c.tagName === cur!.tagName) : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(cur) + 1})` : tag);
    cur = parent;
  }
  parts.unshift(cur?.getAttribute('role') === 'dialog' ? 'dialog' : 'main');
  return { target, info: { kind: KIND[target.tagName] ?? target.tagName.toLowerCase(), label, context, path: parts.join(' > ') } };
}

export function pageName(): string {
  const title = firstLine(document.querySelector('main h1')?.textContent) || 'Derm Path';
  const tab = [...document.querySelectorAll('main button')].find((b) => /border-brand-600|border-brand-400/.test(b.className) && b.className.includes('border-b-2'));
  return tab ? `${title} › ${firstLine(tab.textContent, 40)}` : title;
}

export function deviceName(): string {
  const ua = navigator.userAgent;
  const dev = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'computer';
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return `${dev} (${standalone ? 'Home Screen app' : 'browser'})`;
}

// ---------------------------------------------------------------------------
// unread replies (shown as a number on the 💬 button)
// ---------------------------------------------------------------------------

const SEEN_KEY = 'dermpath.commentRepliesSeen';
export function markRepliesSeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('dermpath-comments-seen'));
}
export function unreadReplies(items: FeedbackComment[]): number {
  let seen = '';
  try {
    seen = localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    /* ignore */
  }
  return items.filter((c) => c.reply && (c.updatedAt ?? c.at) > seen).length;
}
