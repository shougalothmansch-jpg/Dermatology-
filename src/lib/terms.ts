/** Your personal dermatology dictionary: helpers shared by the picker and the Dictionary page. */
import { db } from '../db/db';
import type { Term } from '../db/types';
import { splitSentences } from './autoQuestions';

export const normTerm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Tidies a selection into a dictionary headword ("“Auspitz sign,”" → "Auspitz sign"). */
export function cleanTerm(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/^[\s"'“”‘’([{.,;:!?•\-–—]+|[\s"'“”‘’)\]}.,;:!?•\-–—]+$/g, '')
    .trim();
}

/** A selection short enough to be a term (1–6 words). */
export function looksLikeTerm(s: string): boolean {
  const t = cleanTerm(s);
  return t.length >= 2 && t.length <= 60 && t.split(' ').length <= 6 && /[A-Za-z]/.test(t);
}

export async function findTerm(term: string): Promise<Term | undefined> {
  const n = normTerm(term);
  if (!n) return undefined;
  return (await db.terms.toArray()).find((t) => normTerm(t.term) === n);
}

/** The sentence around a selection, so you remember where you met the word. */
export function contextFor(sel: Selection, term: string): string {
  const node = sel.anchorNode;
  const el = node && (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement);
  const block = el?.closest('p, li, blockquote, td, dd, figcaption, label, h1, h2, h3, h4, div') as HTMLElement | null;
  const text = (block?.innerText || block?.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length < term.length + 5) return '';
  const lower = term.toLowerCase();
  const sentence = splitSentences(text).find((s) => s.toLowerCase().includes(lower)) ?? text;
  return sentence.length > 320 ? sentence.slice(0, 317) + '…' : sentence;
}

export interface BookDefinition {
  sentence: string;
  fileId: string;
  page: number;
}

/**
 * Looks through your indexed textbook pages for sentences that define the term
 * ("Acantholysis is…", "…, known as acantholysis", "acantholysis refers to…").
 * Best candidates first.
 */
export async function definitionsFromBooks(term: string, limit = 3): Promise<BookDefinition[]> {
  const t = term.trim();
  if (t.length < 3) return [];
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const strong = new RegExp(`(?:^|[^A-Za-z])${esc}(?:es|s)?\\s*(?:\\([^)]{1,40}\\)\\s*)?(?:is|are|refers? to|describes?|means|denotes|is defined as|are defined as)\\s`, 'i');
  const weak = new RegExp(`(?:known as|termed|called|defined as|referred to as)\\s+(?:an?\\s+|the\\s+)?${esc}`, 'i');
  const lower = t.toLowerCase();
  const found: (BookDefinition & { score: number })[] = [];
  await db.pdfPages.each((row) => {
    if (!row.text.toLowerCase().includes(lower)) return;
    for (const s of splitSentences(row.text)) {
      if (s.length < 30 || s.length > 400 || !s.toLowerCase().includes(lower)) continue;
      let score = 0;
      if (strong.test(s)) score = 3 + (s.toLowerCase().startsWith(lower) || s.toLowerCase().startsWith(`the ${lower}`) ? 2 : 0);
      else if (weak.test(s)) score = 2;
      if (!score) continue;
      if (/\b(fig(ure)?|table)\b/i.test(s)) score -= 1;
      score -= s.length / 400; // shorter definitions read better
      found.push({ sentence: s, fileId: row.fileId, page: row.page, score });
    }
  });
  found.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  return found.filter((f) => !seen.has(f.sentence) && seen.add(f.sentence)).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Opening the editor from anywhere (the selection pill, the Reader, the page)
// ---------------------------------------------------------------------------

export interface TermDraft {
  term: string;
  context?: string;
  foundIn?: string;
}

type Listener = (d: TermDraft | Term) => void;
let listener: Listener | null = null;

export function onOpenTerm(fn: Listener) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function openTermEditor(d: TermDraft | Term) {
  listener?.(d);
}
