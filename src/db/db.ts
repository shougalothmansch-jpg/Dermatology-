import Dexie, { type Table } from 'dexie';
import type {
  AnkiNotetype,
  Attempt,
  BookFile,
  ClubEntry,
  PdfChunk,
  PdfPageText,
  SyncHash,
  Essay,
  EssayPrompt,
  MediaFile,
  MetaRow,
  Protocol,
  ProtocolTask,
  Question,
  Section,
  Term,
  Textbook,
  Topic, Conference, CvProject,
  ResearchProject, ResearchPaper, ResearchSearch, ResearchSection, ResearchVariable, ResearchOutput, ResearchCheck } from './types';
import {
  SEED_ACTIVITY_TYPES,
  SEED_CLUB_ROLES,
  SEED_ESSAY_TEMPLATES,
  SEED_SYLLABUS,
  SEED_TEXTBOOKS,
} from './seed';
import { nowIso, uid } from '../lib/utils';

export class DermPathDB extends Dexie {
  textbooks!: Table<Textbook, string>;
  sections!: Table<Section, string>;
  topics!: Table<Topic, string>;
  questions!: Table<Question, string>;
  attempts!: Table<Attempt, string>;
  essayPrompts!: Table<EssayPrompt, string>;
  essays!: Table<Essay, string>;
  clubEntries!: Table<ClubEntry, string>;
  protocols!: Table<Protocol, string>;
  protocolTasks!: Table<ProtocolTask, string>;
  meta!: Table<MetaRow, string>;
  pdfs!: Table<BookFile, string>;
  pdfChunks!: Table<PdfChunk, [string, number]>;
  pdfPages!: Table<PdfPageText, [string, number]>;
  syncHashes!: Table<SyncHash, string>;
  /** device-only settings and keys (e.g. the sync key), never synced or backed up */
  device!: Table<{ id: string; [k: string]: unknown }, string>;
  ankiNotetypes!: Table<AnkiNotetype, string>;
  media!: Table<MediaFile, string>;
  terms!: Table<Term, string>;
  conferences!: Table<Conference, string>;
  cvProjects!: Table<CvProject, string>;
  researchProjects!: Table<ResearchProject, string>;
  researchPapers!: Table<ResearchPaper, string>;
  researchSearches!: Table<ResearchSearch, string>;
  researchSections!: Table<ResearchSection, string>;
  researchVariables!: Table<ResearchVariable, string>;
  researchOutputs!: Table<ResearchOutput, string>;
  researchChecks!: Table<ResearchCheck, string>;

  constructor() {
    super('derm-path');
    this.version(1).stores({
      textbooks: 'id, order',
      sections: 'id, order',
      topics: 'id, sectionId, order, status',
      questions: 'id, topicId, textbookId, srs.due, createdAt',
      attempts: 'id, questionId, topicId, date',
      essayPrompts: 'id, topicId, isTemplate',
      essays: 'id, topicId, createdAt',
      clubEntries: 'id, date, role, activityType',
      protocols: 'id, updatedAt',
      protocolTasks: 'id, protocolId, due',
      meta: 'key',
    });
    this.version(2).stores({
      questions: 'id, topicId, textbookId, srs.due, createdAt, attempts, firstStudied, anki.cardId, [attempts+createdAt]',
      bookFiles: 'id, textbookId',
      ankiNotetypes: 'id',
      media: 'name',
    });
    // v3: PDFs move to chunked storage. The old single-blob table is dropped without
    // being read (reading huge blobs is what crashed Safari); PDFs must be re-added.
    this.version(3).stores({
      bookFiles: null,
      pdfs: 'id, textbookId',
      pdfChunks: '[fileId+index], fileId',
    });
    this.version(4).stores({
      pdfPages: '[fileId+page], fileId',
    });
    this.version(5).stores({
      syncHashes: 'id',
      device: 'id',
    });
    this.version(6).stores({
      terms: 'id, term, updatedAt',
    });
    this.version(7).stores({
      conferences: 'id, startDate, status',
    });
    this.version(8).stores({
      cvProjects: 'id, status, type, updatedAt',
    });
    // v9: research workspace (v8 was taken by CV projects)
    this.version(9).stores({
      researchProjects: 'id, code, status, updatedAt',
      researchPapers: 'id, projectId',
      researchSearches: 'id, projectId',
      researchSections: 'id, projectId',
      researchVariables: 'id, projectId',
      researchOutputs: 'id, projectId',
      researchChecks: 'id, projectId',
    });
    this.on('populate', (tx) => {
      const seed = buildSeed();
      tx.table('textbooks').bulkAdd(seed.textbooks);
      tx.table('sections').bulkAdd(seed.sections);
      tx.table('topics').bulkAdd(seed.topics);
      tx.table('essayPrompts').bulkAdd(seed.essayPrompts);
      tx.table('meta').bulkAdd(seed.meta);
    });
  }
}

export const db = new DermPathDB();

export const TABLE_NAMES = [
  'textbooks',
  'sections',
  'topics',
  'questions',
  'attempts',
  'essayPrompts',
  'essays',
  'clubEntries',
  'protocols',
  'protocolTasks',
  'meta',
  'ankiNotetypes',
  'terms',
  'conferences',
  'cvProjects',
  'researchProjects',
  'researchPapers',
  'researchSearches',
  'researchSections',
  'researchVariables',
  'researchOutputs',
  'researchChecks',
] as const;

/** Tables holding a research project's own records (deleted with the project). */
export const RESEARCH_CHILD_TABLES = ['researchPapers', 'researchSearches', 'researchSections', 'researchVariables', 'researchOutputs', 'researchChecks'] as const;

/** Large binary tables kept out of the JSON backup (PDFs and deck images). */
export const BINARY_TABLES = ['pdfs', 'pdfChunks', 'pdfPages', 'media'] as const;
export const ALL_TABLES = [...TABLE_NAMES, ...BINARY_TABLES] as const;
export type TableName = (typeof TABLE_NAMES)[number];

export function buildSeed() {
  const now = nowIso();
  const textbooks: Textbook[] = SEED_TEXTBOOKS.map((t, i) => ({ id: uid(), ...t, order: i }));
  const sections: Section[] = [];
  const topics: Topic[] = [];
  SEED_SYLLABUS.forEach((s, si) => {
    const sectionId = uid();
    sections.push({ id: sectionId, name: s.section, order: si });
    s.topics.forEach((name, ti) =>
      topics.push({
        id: uid(),
        sectionId,
        name,
        order: ti,
        chapters: {},
        status: 'Not started',
        confidence: 0,
        notes: '',
        updatedAt: now,
      }),
    );
  });
  const essayPrompts: EssayPrompt[] = SEED_ESSAY_TEMPLATES.map((text) => ({
    id: uid(),
    text,
    isTemplate: true,
    createdAt: now,
  }));
  const meta: MetaRow[] = [
    { key: 'clubRoles', value: SEED_CLUB_ROLES },
    { key: 'activityTypes', value: SEED_ACTIVITY_TYPES },
  ];
  return { textbooks, sections, topics, essayPrompts, meta };
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return (row?.value as T) ?? fallback;
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}
