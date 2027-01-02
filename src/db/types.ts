// ---------- Study ----------

export interface Textbook {
  id: string;
  name: string;
  shortName: string;
  edition?: string;
  order: number;
}

export interface Section {
  id: string;
  name: string;
  order: number;
}

export const TOPIC_STATUSES = [
  'Not started',
  'Reading',
  'Questions done',
  'Essay done',
  'Mastered',
] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

export interface Topic {
  id: string;
  sectionId: string;
  name: string;
  order: number;
  /** textbookId -> chapter reference (free text, e.g. "12" or "12–13") */
  chapters: Record<string, string>;
  /** where this topic is covered in your PDFs (used to find book quotes and write questions) */
  pages?: TopicPages[];
  status: TopicStatus;
  /** 0 = unrated, 1–5 */
  confidence: number;
  notes: string;
  updatedAt: string;
}

export interface TopicPages {
  fileId: string;
  from: number; // PDF pages, inclusive
  to: number;
}

export type QuestionType = 'mcq' | 'short' | 'anki';

export interface SrsState {
  ease: number;
  interval: number; // days
  reps: number;
  lapses: number;
  due: string; // YYYY-MM-DD
  lastReviewed?: string;
}

/** Where in one of your own textbook PDFs a question comes from. */
export interface QuestionSource {
  fileId: string;
  page: number; // 1-based PDF page
  quote: string; // exact passage, stored only on this device
}

/** Fields carried by cards imported from Anki. */
export interface AnkiCardData {
  cardId: number; // Anki card id — used to avoid duplicates on re-import
  noteId: number;
  notetypeId: string; // AnkiNotetype.id (holds the card CSS)
  deck: string;
  front: string; // rendered HTML (image src = media filenames)
  back: string;
}

export interface Question {
  id: string;
  topicId: string;
  textbookId?: string;
  chapter?: string;
  source?: QuestionSource;
  anki?: AnkiCardData;
  /** YYYY-MM-DD of the first time this question was answered (for the new-cards/day limit) */
  firstStudied?: string;
  type: QuestionType;
  stem: string;
  options: string[]; // MCQ only
  correctIndex: number; // MCQ only
  answer: string; // short answer model answer
  explanation: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
  srs: SrsState;
  attempts: number;
  correct: number;
}

export interface Attempt {
  id: string;
  questionId: string;
  topicId: string;
  correct: boolean;
  quality: number; // 0–5
  date: string; // ISO datetime
}

export interface EssayPrompt {
  id: string;
  /** Use {topic} as a placeholder for the topic name in templates */
  text: string;
  isTemplate: boolean;
  topicId?: string;
  createdAt: string;
}

export const RUBRIC_CRITERIA = [
  { key: 'structure', label: 'Structure & flow' },
  { key: 'pathogenesis', label: 'Pathogenesis' },
  { key: 'clinical', label: 'Clinical features' },
  { key: 'differentials', label: 'Differentials' },
  { key: 'investigations', label: 'Investigations' },
  { key: 'management', label: 'Management' },
  { key: 'references', label: 'References' },
] as const;
export type RubricKey = (typeof RUBRIC_CRITERIA)[number]['key'];

export interface Essay {
  id: string;
  topicId: string;
  prompt: string;
  content: string; // HTML
  wordCount: number;
  timeLimitMin?: number;
  durationSec: number;
  rubric: Partial<Record<RubricKey, number>>; // 0–5 each
  score: number; // percentage 0–100
  reflection: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * A PDF of (part of) one of your textbooks, stored only on this device.
 * The bytes live separately in PdfChunk rows so that listing PDFs never
 * touches the (possibly huge) file data — important for iPhone memory.
 */
export interface BookFile {
  id: string;
  textbookId: string;
  name: string; // e.g. "Ch. 8 Psoriasis" or the file name
  size: number;
  chunkSize: number;
  chunkCount: number;
  pageCount: number;
  /** printed page number of PDF page 1 minus 1 (so printed = pdfPage + offset); optional */
  pageOffset?: number;
  hasText: boolean; // false for scanned PDFs without a text layer
  lastPage?: number;
  /** when it was last open in the reader */
  readAt?: string;
  /** how many pages' text has been saved for searching (equals pageCount when done) */
  indexedPages?: number;
  /** content fingerprint — identical on every device that adds the same PDF (used by sync) */
  fingerprint?: string;
  addedAt: string;
}

/** Text of one PDF page, saved so the app can search your books for quotes. */
export type ConferenceStatus = 'Interested' | 'Planning' | 'Registered' | 'Attended' | 'Skipped';
export type ConferenceRole = 'Attendee' | 'Poster' | 'Oral presentation' | 'Speaker' | 'Organiser';

export interface Conference {
  id: string;
  name: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;
  location?: string;
  online?: boolean;
  website?: string;
  status: ConferenceStatus;
  role?: ConferenceRole;
  abstractDeadline?: string;
  earlyBirdDeadline?: string;
  registrationDeadline?: string;
  /** your registration or confirmation number */
  registrationId?: string;
  /** what you're submitting or presenting */
  abstractTitle?: string;
  cmeHours?: number;
  cost?: string;
  notes?: string;
  /** after attending: what you learned */
  takeaways?: string;
  createdAt: string;
  updatedAt: string;
}

export type CvStatus = 'Idea' | 'In progress' | 'Submitted' | 'Under review' | 'Revisions' | 'Accepted' | 'Published' | 'Presented' | 'Rejected' | 'On hold';
export type CvType = 'Original article' | 'Case report' | 'Review' | 'Systematic review' | 'Letter' | 'Book chapter' | 'Poster' | 'Oral presentation' | 'Quality improvement' | 'Grant' | 'Award' | 'Other';

/** A research project or output, kept for your CV. `show` says which details go into the CV entry. */
export interface CvProject {
  id: string;
  title: string;
  type: CvType;
  status: CvStatus;
  authors?: string;
  role?: string;
  venue?: string; // journal or meeting
  year?: string;
  volume?: string;
  pages?: string;
  doi?: string;
  pmid?: string;
  url?: string;
  submittedOn?: string;
  publishedOn?: string;
  supervisor?: string;
  funding?: string;
  award?: string;
  impact?: string;
  notes?: string;
  protocolId?: string;
  /** include this project in the CV at all */
  inCv: boolean;
  /** detail key → shown in the CV entry */
  show: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

export interface PdfPageText {
  fileId: string;
  page: number;
  text: string;
}

/** One slice (a few MB) of a stored PDF. */
export interface PdfChunk {
  fileId: string;
  index: number;
  data: ArrayBuffer;
}

export interface AnkiNotetype {
  id: string; // `${importId}:${ankiNotetypeId}`
  name: string;
  css: string;
}

/** An image or other media file from an Anki deck. */
export interface MediaFile {
  name: string; // file name as referenced on cards
  blob: Blob;
}

// ---------- Sync (device-only, never synced themselves) ----------

/** What a record looked like at its last sync, to spot local changes. id = `${table}:${primaryKey}` */
export interface SyncHash {
  id: string;
  hash: string; // 'DEL' for a deleted record
  at: number; // change time (ms) of that version
}

// ---------- Interest group ----------

export interface ClubEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  role: string;
  activityType: string;
  description: string;
  hours: number;
  people: string;
  outcome: string;
  links: string[];
  createdAt: string;
  updatedAt: string;
}

// ---------- Research ----------

export interface ManuscriptSection {
  id: string;
  title: string;
  html: string;
  words: number;
}

/** The writing space that goes with a research project. */
export interface Manuscript {
  topic: string;
  brainstorm: string;
  searches: { id: string; database: string; string: string; date?: string; hits?: string }[];
  pico: { p: string; i: string; c: string; o: string; s: string };
  skeleton: string;
  sections: ManuscriptSection[];
}

export interface Protocol {
  id: string; // PRS-YYYY-NNN
  name: string;
  fields: Record<string, string>;
  manuscript?: Manuscript;
  createdAt: string;
  updatedAt: string;
}

export interface ProtocolTask {
  id: string;
  protocolId: string;
  title: string;
  due: string; // YYYY-MM-DD or ''
  done: boolean;
  isMilestone: boolean;
  createdAt: string;
}

// ---------- Misc ----------

export interface MetaRow {
  key: string;
  value: unknown;
}

// ---------- Personal dictionary ----------

export interface Term {
  id: string;
  term: string;
  definition: string;
  /** the sentence you found it in (from a quiz, Anki card, Foundations or your textbook) */
  context?: string;
  /** where you found it, e.g. "Learn › Review" or "Bolognia, p. 112" */
  foundIn?: string;
  topicId?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Research workspace: one record per item, so edits on two devices never collide.
// ---------------------------------------------------------------------------

export type ResearchFramework = 'PICO' | 'PECO' | 'PICOS';
export type ResearchStatus = 'Active' | 'Paused' | 'Submitted' | 'Published' | 'Stopped';

export interface ResearchProject {
  id: string; // uid()
  /** display only, RES-YYYY-NNN */
  code: string;
  title: string;
  field?: string;
  setting?: string;
  role?: string;
  experience?: string;
  idea?: string;
  /** false until the PubMed search (stage 2) is confirmed */
  ideaValidated?: boolean;
  question?: string;
  aim?: string;
  gap?: string;
  design?: string;
  stage: number; // 1–8
  status: ResearchStatus;
  framework: ResearchFramework;
  pico: { p?: string; i?: string; c?: string; o?: string; o2?: string; s?: string };
  flow?: string;
  /** stage 7: aggregated, anonymised figures only */
  summary?: string;
  targetDate?: string;
  nextAction?: string;
  /** American spelling in prompts (British by default) */
  american?: boolean;
  screened?: number;
  protocolId?: string;
  conferenceId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ScreeningStatus = 'To screen' | 'Included' | 'Excluded' | 'Maybe';

export interface ResearchPaper {
  id: string;
  projectId: string;
  title: string;
  authors?: string;
  year?: string;
  journal?: string;
  pmid?: string;
  doi?: string;
  screening: ScreeningStatus;
  isScaffold?: boolean;
  readFullText?: boolean;
  keyFinding?: string;
  limitation?: string;
  gapNoted?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchSearch {
  id: string;
  projectId: string;
  kind: 'broad' | 'narrow';
  string: string;
  captures?: string;
  misses?: string;
  dateRun?: string;
  results?: string;
  notes?: string;
  updatedAt: string;
}

export type SectionStatus = 'Not started' | 'Drafting' | 'AI draft, unchecked' | 'Checked against my results' | 'Final';

export interface ResearchSection {
  id: string;
  projectId: string;
  name: string;
  order: number;
  wordTarget?: number;
  outline?: string;
  model?: string;
  draft?: string;
  status: SectionStatus;
  /** ids of the "before Final" confirmations ticked */
  checks: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ResearchVariable {
  id: string;
  projectId: string;
  name: string;
  definition?: string;
  type?: string;
  units?: string;
  outcome?: string;
  order: number;
  identifier?: boolean;
  updatedAt: string;
}

export type OutputSource = 'Me' | 'Claude' | 'ChatGPT' | 'NotebookLM' | 'Other';

export interface ResearchOutput {
  id: string;
  projectId: string;
  stage: number;
  title: string;
  text: string;
  source: OutputSource;
  verified: boolean;
  /** stage 1 ideas: short rationale, feasibility and whether it's the chosen one */
  idea?: { rationale?: string; feasibility?: string; chosen?: boolean };
  createdAt: string;
}

export interface ResearchCheck {
  /** `${projectId}|${checkId}` — the same on every device, so two confirmations never duplicate */
  id: string;
  projectId: string;
  checkId: string;
  confirmedAt: string;
  note?: string;
}
