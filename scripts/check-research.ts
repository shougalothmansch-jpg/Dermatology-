/**
 * npm run check:research — checks that every reminder in the brief exists with
 * its level and places, and that the identifier scan catches / ignores the right things.
 * Runs with Node's built-in TypeScript support (no extra packages).
 */
import { REMINDERS, remindersFor } from '../src/lib/researchReminders.ts';
import { scanIdentifiers } from '../src/lib/identifierScan.ts';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failed++;
    console.log('FAIL', msg);
  }
};

// id → [level, places it must appear in]
const all = [1, 2, 3, 4, 5, 6, 7, 8];
const EXPECTED: Record<string, [string, (number | string)[]]> = {
  R1: ['red', [...all, 'ai']], R2: ['red', [6, 7]], R3: ['red', [6, 7]], R4: ['red', all], R5: ['red', [3, 8]], R6: ['red', [8]], R7: ['red', [7, 8]],
  A1: ['amber', [1, 2, 3]], A2: ['amber', [1, 2]], A3: ['amber', [2, 3]], A4: ['amber', [3]], A5: ['amber', [5]], A6: ['amber', [8]], A7: ['amber', [8]],
  B1: ['blue', all], B2: ['blue', all], B3: ['blue', all], B4: ['blue', ['reminders']],
  B5: ['blue', ['plan']], B6: ['blue', ['plan']], B7: ['blue', ['plan']], B8: ['blue', ['plan']], B9: ['blue', ['plan']], B10: ['blue', ['plan']], B11: ['blue', ['plan']],
  B12: ['blue', ['reminders']],
  X1: ['red', []], X2: ['red', []], X3: ['amber', []], X4: ['red', []],
};
for (const [id, [level, places]] of Object.entries(EXPECTED)) {
  const r = REMINDERS.find((x) => x.id === id);
  check(!!r, `${id} missing`);
  if (!r) continue;
  check(r.level === level, `${id} should be ${level}`);
  for (const p of places) check(remindersFor(p as never).some((x) => x.id === id), `${id} not shown in ${p}`);
  check(!!r.addition === id.startsWith('X'), `${id} addition flag`);
  check(id.startsWith('X') ? r.source === '' : /^(Guide|Workbook), pp?\. \d/.test(r.source), `${id} source "${r.source}"`);
}
check(REMINDERS.length === Object.keys(EXPECTED).length, `expected ${Object.keys(EXPECTED).length} reminders, found ${REMINDERS.length}`);
check(new Set(REMINDERS.map((r) => r.id)).size === REMINDERS.length, 'duplicate reminder ids');

// identifier scan (all invented)
const catches: [string, string][] = [
  ['Call her on 0551234567 tomorrow', 'Phone number'],
  ['mobile +966 55 123 4567', 'Phone number'],
  ['ID 1098765432 on the form', 'National ID / Iqama'],
  ['Iqama 2345678901', 'National ID / Iqama'],
  ['MRN 449120 was reviewed', 'Identifier label'],
  ['DOB 03/04/1990', 'Identifier label'],
  ['seen on 12 March 2024', 'Exact date'],
  ['email jane.doe@example.com', 'Email'],
];
for (const [text, kind] of catches) {
  const m = scanIdentifiers(text);
  check(m.some((x) => x.kind === kind), `scan should catch ${kind} in "${text}" (got ${JSON.stringify(m.map((x) => x.kind))})`);
}
const ignores = [
  'See PMID: 31234567 for details',
  'PMID 12345678',
  'doi:10.1016/j.jaad.2023.01.002',
  'https://doi.org/10.1111/bjd.19876',
  '("vitiligo"[tiab]) AND 2015:2025[dp]',
  'n = 1234 patients aged 18–65, p = 0.03, 95% CI 1.2–3.4',
  'https://pubmed.ncbi.nlm.nih.gov/?term=psoriasis%201234567890',
];
for (const text of ignores) {
  const m = scanIdentifiers(text);
  check(m.length === 0, `scan should ignore "${text}" (flagged ${JSON.stringify(m.map((x) => x.text))})`);
}
check(scanIdentifiers('MRN 449120', new Set(['mrn'])).length === 0, 'allowed match is skipped');

console.log(failed ? `${failed} check(s) failed` : `All research checks passed (${REMINDERS.length} reminders, ${catches.length + ignores.length} scan cases).`);
process.exit(failed ? 1 : 0);
