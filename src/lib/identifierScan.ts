/**
 * Looks for text that may identify a patient before project text leaves the app
 * (copy a prompt, ask Claude, copy or save the project document).
 *
 * It's a safety net, not proof: it can miss things, and a clean result doesn't
 * mean the text is anonymous. Kept free of imports so it can be tested in Node.
 */

export type IdentifierKind = 'Email' | 'Phone number' | 'National ID / Iqama' | 'Exact date' | 'Identifier label';

export interface IdentifierMatch {
  start: number;
  end: number;
  text: string;
  kind: IdentifierKind;
}

const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const RULES: [IdentifierKind, RegExp][] = [
  ['Email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  // Saudi mobiles 05XXXXXXXX, +966 / 00966, and other international or grouped numbers
  ['Phone number', /(?:\+|00)\s?966[\s-]?5\d(?:[\s-]?\d){7}\b/g],
  ['Phone number', /(?<![\w/.])05\d(?:[\s-]?\d){7}\b/g],
  ['Phone number', /(?<![\w/.])\+\d{1,3}(?:[\s-]?\d){7,12}\b/g],
  ['Phone number', /(?<![\w/.])\(?0\d{1,3}\)?[\s-]\d{3,4}[\s-]\d{3,4}\b/g],
  // Saudi national ID (starts with 1) or Iqama (starts with 2): 10 digits
  ['National ID / Iqama', /(?<![\w/.:-])[12]\d{9}(?![\w/.-])/g],
  ['Exact date', /\b\d{1,2}[/.-]\d{1,2}[/.-](?:19|20)\d{2}\b/g],
  ['Exact date', /\b(?:19|20)\d{2}-\d{1,2}-\d{1,2}\b/g],
  ['Exact date', new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+(?:19|20)\\d{2}\\b`, 'gi')],
  ['Exact date', new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+(?:19|20)\\d{2}\\b`, 'gi')],
  ['Identifier label', /\b(?:MRN|medical\s+record\s+(?:no\.?|number)|file\s+(?:no\.?|number)|hospital\s+(?:no\.?|number)|D\.?O\.?B\.?|date\s+of\s+birth|patient(?:'s)?\s+name|national\s+ID|iqama(?:\s+(?:no\.?|number))?)\b/gi],
];

/** Spans that are not identifiers even though they contain numbers: DOIs, PMIDs, PubMed links. */
const SAFE: RegExp[] = [
  /\b10\.\d{4,9}\/[^\s"<>]+/g, // DOI
  /\bdoi:\s*\S+/gi,
  /\bPMID:?\s*\d{1,9}\b/gi,
  /\bPMCID:?\s*PMC\d+\b/gi,
  /https?:\/\/\S+/g,
];

export function scanIdentifiers(text: string, allowed: ReadonlySet<string> = new Set()): IdentifierMatch[] {
  if (!text) return [];
  const safe: [number, number][] = [];
  for (const re of SAFE) for (const m of text.matchAll(re)) safe.push([m.index!, m.index! + m[0].length]);
  const inSafe = (a: number, b: number) => safe.some(([s, e]) => a >= s && b <= e);
  const out: IdentifierMatch[] = [];
  for (const [kind, re] of RULES) {
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      if (inSafe(start, end)) continue;
      if (out.some((o) => start < o.end && end > o.start)) continue; // already flagged
      const t = m[0].trim();
      if (allowed.has(t.toLowerCase())) continue;
      out.push({ start, end, text: t, kind });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
