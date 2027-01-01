/**
 * Every research warning and reminder, in one place. Stage pages and the
 * Reminders tab both read from here, so the wording never drifts.
 *
 * Wording is the app's own. `source` points to the printed page of the booklet the
 * idea comes from (Guide = "Claude for Researchers", Workbook = "Research Crash
 * Course Workbook", both by Dr Simona Ippoliti). X-items are Derm Path additions.
 *
 * Kept free of imports so `npm run check:reminders` can run it directly in Node.
 */

export type ReminderLevel = 'red' | 'amber' | 'blue';
/** a stage number (1–8), or one of the other places a reminder appears */
export type ReminderPlace = number | 'all' | 'ai' | 'plan' | 'reminders';

export interface Reminder {
  id: string;
  level: ReminderLevel;
  title: string;
  text: string;
  places: ReminderPlace[];
  /** e.g. "Guide, p. 19" — empty for Derm Path additions */
  source: string;
  /** shown under "Derm Path additions" */
  addition?: boolean;
  /** strongest in these stages (shown first there) */
  strongestIn?: number[];
}

export const LEVELS: Record<ReminderLevel, { word: string; icon: string; meaning: string }> = {
  red: { word: 'Safety', icon: '⛔', meaning: 'Safety or integrity — always applies' },
  amber: { word: 'Check', icon: '⚠', meaning: 'Check before you trust it' },
  blue: { word: 'Habit', icon: 'ℹ', meaning: 'A working habit that helps' },
};

const ALL_STAGES = [1, 2, 3, 4, 5, 6, 7, 8];

export const REMINDERS: Reminder[] = [
  // ---- red: safety and integrity ----
  { id: 'R1', level: 'red', title: 'No patient data in AI tools', text: 'Never paste anything that could identify a patient into Claude, ChatGPT or any other public AI tool. Patient data stays in your institution’s approved systems. When brainstorming, use anonymised or made-up examples.', places: [...ALL_STAGES, 'all', 'ai'], source: 'Guide, pp. 6, 19' },
  { id: 'R2', level: 'red', title: 'Anonymise fully first', text: 'Before anything leaves an approved system, strip names, dates of birth, hospital and national ID numbers, addresses, exact dates and any other detail that could point to a person. Pseudonymised (coded) data is not anonymised data.', places: [6, 7], source: 'Guide, p. 19' },
  { id: 'R3', level: 'red', title: 'Share summaries, not rows', text: 'The safer route is to share only aggregated, anonymised figures — or to use AI to plan your tables and explain variables without it ever seeing raw data.', places: [6, 7], source: 'Guide, p. 19' },
  { id: 'R4', level: 'red', title: 'You are the author', text: 'You are the author and the guarantor of this work. AI can assist, but the science and the conclusions are yours to decide. Letting a tool write the paper risks rejection and your reputation.', places: [...ALL_STAGES, 'all'], strongestIn: [8], source: 'Guide, pp. 4, 6, 8' },
  { id: 'R5', level: 'red', title: 'References can be invented', text: 'AI tools can make up references that look real. Never cite a paper you haven’t opened and read yourself. Leave [Reference] where a citation belongs and add the real one yourself.', places: [3, 8], source: 'Guide, pp. 8, 21' },
  { id: 'R6', level: 'red', title: 'Fluent is not true', text: 'A draft can read beautifully and still be wrong for your data. This is the biggest risk when drafting: check every line against your actual results.', places: [8], source: 'Guide, pp. 8, 20' },
  { id: 'R7', level: 'red', title: 'Re-run the statistics', text: 'Any statistics from an AI tool are provisional at best. Journals won’t accept analyses you didn’t run. Re-run everything in proper statistical software.', places: [7, 8], source: 'Guide, p. 20' },

  // ---- amber: check before you trust it ----
  { id: 'A1', level: 'amber', title: 'Confidence isn’t accuracy', text: 'Treat any feasibility claim, number or citation from a chat as unconfirmed until you’ve checked it in the literature.', places: [1, 2, 3], source: 'Guide, pp. 8, 11' },
  { id: 'A2', level: 'amber', title: 'Check it hasn’t been done', text: 'An idea may already have been studied many times. A conversation doesn’t validate a topic — a real PubMed search does. Don’t skip it.', places: [1, 2], source: 'Guide, pp. 11, 12' },
  { id: 'A3', level: 'amber', title: 'Do your own reading', text: 'AI is not a literature review. Search, download and read the papers yourself, and keep your own reference library.', places: [2, 3], source: 'Guide, pp. 8, 14' },
  { id: 'A4', level: 'amber', title: 'Only papers you have read', text: 'Use AI to help process papers only after you’ve read them, and only from the text you give it.', places: [3], source: 'Guide, p. 14' },
  { id: 'A5', level: 'amber', title: 'Skeleton before writing', text: 'Build the paper’s skeleton before drafting anything. How good it is depends on how much context you give.', places: [5], source: 'Guide, p. 17' },
  { id: 'A6', level: 'amber', title: 'One section at a time', text: 'Never have the whole paper drafted in one go. Draft a section, check it, correct it, then move to the next.', places: [8], source: 'Guide, pp. 6, 20, 21' },
  { id: 'A7', level: 'amber', title: 'No overclaiming', text: 'Don’t let the text claim more than your data shows. Flag uncertainty, and ask rather than fill a gap with a guess.', places: [8], source: 'Guide, p. 21' },

  // ---- blue: working habits ----
  { id: 'B1', level: 'blue', title: 'One project, one space', text: 'Keep each project in its own space, and start a fresh chat for each stage.', places: [...ALL_STAGES, 'all'], source: 'Guide, p. 9' },
  { id: 'B2', level: 'blue', title: 'Keep one project document', text: 'Save every useful output into one project document outside the chat. If a chat loses track, or you switch tools, nothing is lost.', places: [...ALL_STAGES, 'all'], source: 'Guide, pp. 9, 10' },
  { id: 'B3', level: 'blue', title: 'Usage runs out', text: 'Claude’s usage can run out sooner than you expect. Paste the short project document rather than continuing a long chat.', places: [...ALL_STAGES, 'all'], source: 'Guide, pp. 8, 10, 18' },
  { id: 'B4', level: 'blue', title: 'Tools change', text: 'AI tools change all the time. Rely on the workflow and your own judgement, not on a fixed list of features or prices.', places: ['reminders'], source: 'Guide, pp. 5, 23' },
  { id: 'B5', level: 'blue', title: 'Short protected blocks', text: 'Work in protected blocks of 20–30 minutes on one high-impact task. Don’t wait for a free day.', places: ['plan'], source: 'Workbook, p. 27' },
  { id: 'B6', level: 'blue', title: 'Start imperfectly', text: 'Begin before you feel ready. Progress comes from showing up consistently, not from perfection.', places: ['plan'], source: 'Workbook, pp. 27, 36' },
  { id: 'B7', level: 'blue', title: 'Write the plan down', text: 'Often the real obstacle is not time or ability but the lack of a written plan. Put yours on paper.', places: ['plan'], source: 'Workbook, pp. 21, 26' },
  { id: 'B8', level: 'blue', title: 'Know your why', text: 'Be clear why this matters to you. Without a strong reason, even a good plan loses pace.', places: ['plan'], source: 'Workbook, p. 18' },
  { id: 'B9', level: 'blue', title: 'Don’t do it alone', text: 'You don’t need a big team. One person you can ask for feedback is enough to start.', places: ['plan'], source: 'Workbook, p. 29' },
  { id: 'B10', level: 'blue', title: 'Show up, not promise', text: 'You don’t have to promise a publication — only to keep showing up and doing the work.', places: ['plan'], source: 'Workbook, p. 36' },
  { id: 'B11', level: 'blue', title: 'Your plan is private', text: 'Your plan is for you. Answer honestly, keep it safe, and come back to it.', places: ['plan'], source: 'Workbook, pp. 8, 9' },
  { id: 'B12', level: 'blue', title: 'Booklets are personal', text: 'The booklets this method comes from are for your personal use. Don’t share or republish them.', places: ['reminders'], source: 'Workbook, p. 3' },

  // ---- Derm Path additions (not in the booklets) ----
  { id: 'X1', level: 'red', title: 'Clinical photos identify people', text: 'A clinical photograph can identify a patient through the face, tattoos, jewellery, a rare lesion or hidden photo data (location, date, device). Don’t add photos here or to AI tools.', places: [6, 7, 'ai'], source: '', addition: true },
  { id: 'X2', level: 'red', title: 'Ethics first', text: 'Confirm ethics or institutional review requirements, and any consent or waiver, before you collect any data.', places: [5, 6, 7], source: '', addition: true },
  { id: 'X3', level: 'amber', title: 'Journal AI policy', text: 'Check the target journal’s policy on AI use, and disclose it the way they ask.', places: [8], source: '', addition: true },
  { id: 'X4', level: 'red', title: 'Not a patient-records system', text: 'Derm Path is not an approved system for patient records. Keep study plans, variable names and summary figures here — never patient rows.', places: [6, 7, 'all'], source: '', addition: true },
];

const LEVEL_ORDER: ReminderLevel[] = ['red', 'amber', 'blue'];

/** Reminders for a stage (or other place), reds first; the stage's "strongest" ones lead. */
export function remindersFor(place: ReminderPlace): Reminder[] {
  return REMINDERS.filter((r) => r.places.includes(place)).sort(
    (a, b) =>
      LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) ||
      Number(typeof place === 'number' && !!b.strongestIn?.includes(place)) - Number(typeof place === 'number' && !!a.strongestIn?.includes(place)),
  );
}

/** Reminders specific to a stage (not the ones shown on every stage), for the stage's warning box. */
export function stageWarnings(stage: number): Reminder[] {
  return remindersFor(stage).filter((r) => !r.places.includes('all') || r.strongestIn?.includes(stage));
}

export const reminderById = (id: string) => REMINDERS.find((r) => r.id === id);
