/**
 * Prompt templates for the research workspace, filled from a project's fields.
 * Each prompt uses only the fields it needs. Blanks are written [[like this]] so the
 * page can highlight them; copied text shows them as [fill in: like this].
 */
import type { ResearchPaper, ResearchProject, ResearchSearch, ResearchSection, ResearchVariable, ResearchOutput, ProtocolTask } from '../db/types';
import { designById, STAGES, stageName, countPlaceholders } from './research';

export const DEFAULT_RULES = [
  'Act as my assistant. I am the author and I decide the clinical conclusions.',
  'Never invent references or data. Write [Reference] wherever a citation is needed.',
  'Use only what I give you. If something is missing, ask me instead of guessing.',
  'Work on one section at a time, then wait for my approval before continuing.',
  'Be concise and scientific. Don’t overclaim, and state uncertainty clearly.',
];
const spellingRule = (american?: boolean) => (american ? 'Use American spelling.' : 'Use British spelling.');

export type PromptKind = 'brainstorm' | 'pubmed' | 'pico' | 'datasheet' | 'section';
export const PROMPT_STAGE: Record<PromptKind, number> = { brainstorm: 1, pubmed: 2, pico: 4, datasheet: 6, section: 8 };
export const PROMPT_TITLE: Record<PromptKind, string> = {
  brainstorm: 'Brainstorm ideas',
  pubmed: 'Build PubMed search strings',
  pico: 'Shape the question (PICO)',
  datasheet: 'Plan the data sheet and flowchart',
  section: 'Adapt a section from my model',
};
export const STAGE_PROMPT: Partial<Record<number, PromptKind>> = { 1: 'brainstorm', 2: 'pubmed', 4: 'pico', 6: 'datasheet', 8: 'section' };

const v = (x: string | undefined, blank: string) => (x && x.trim() ? x.trim() : `[[${blank}]]`);

export function buildPrompt(kind: PromptKind, p: ResearchProject, rules: string[], section?: ResearchSection): string {
  const d = designById(p.design);
  const body: string[] = [];
  switch (kind) {
    case 'brainstorm':
      body.push(
        'Help me brainstorm research ideas I could realistically complete.',
        `My role: ${v(p.role, 'your role, e.g. dermatology resident, year 2')}`,
        `My research experience: ${v(p.experience, 'e.g. one case report, no original studies yet')}`,
        `Field or interest: ${v(p.field, 'e.g. paediatric dermatology, acne, hair disorders')}`,
        `Setting and what I can reach: ${v(p.setting, 'e.g. university hospital outpatient clinic, electronic records from 2019')}`,
        '',
        'Suggest 8–10 ideas that suit my level and setting: data that is easy to collect, work that fits around clinical duties, and a fair chance of publication.',
        'For each idea give: a working title, a one-line rationale, and a one-line feasibility note (data source, rough sample, time needed).',
        'Don’t claim an idea is new: I will check each one in PubMed myself.',
      );
      break;
    case 'pubmed':
      body.push(
        'Help me write PubMed search strings for this topic.',
        `Topic or question: ${v(p.question || p.idea || p.title, 'your topic or question')}`,
        `Population: ${v(p.pico.p, 'who')}`,
        `Intervention or exposure: ${v(p.pico.i, 'what')}`,
        p.pico.o ? `Outcome: ${p.pico.o}` : '',
        '',
        'Use MeSH terms with [mh], free-text words with [tiab], and Boolean operators (AND, OR, NOT) with brackets.',
        'Give two versions: a BROAD one and a NARROW one. For each, say in one line what it captures and what it may miss.',
        'My aim is to find 3–5 strong background papers. Don’t list papers or results: I will run the searches in PubMed myself.',
      );
      break;
    case 'pico':
      body.push(
        'Help me turn my research question into a clear framework.',
        `Working question: ${v(p.question || p.idea, 'your question')}`,
        `Gap I found: ${v(p.gap, 'the gap, in your own words')}`,
        p.design || d ? `Planned design: ${d?.name ?? p.design}` : 'Planned design: [[design, if known]]',
        `Preferred framework: ${p.framework}`,
        '',
        'Give a table with Population, Intervention (or Exposure), Comparison, Outcomes' + (p.framework === 'PICOS' ? ', Study design' : '') + '.',
        'Split outcomes into one primary outcome and the secondary outcomes.',
        'If PECO (for observational studies) or PICOS (adds design) fits better than what I chose, say so and explain why in one line.',
        'Then suggest one sentence for the aim.',
      );
      break;
    case 'datasheet':
      body.push(
        'Help me plan the data collection sheet for this study. I will not share any patient data with you.',
        `Question: ${v(p.question, 'your question')}`,
        `Design: ${v(d?.name ?? p.design, 'design')}`,
        `Primary outcome: ${v(p.pico.o, 'primary outcome')}`,
        `Secondary outcomes: ${v(p.pico.o2, 'secondary outcomes')}`,
        `Population: ${v(p.pico.p, 'population')}`,
        '',
        'List at least 20 specific variables tied to these outcomes, as a table I can paste into Excel, with columns: Variable, Definition, Type (number / category / yes-no / date-free), Units or codes, Linked outcome.',
        'Include no identifiers: no names, dates of birth, record or ID numbers, phone numbers, addresses, photos or exact dates. Use age in years and days from baseline instead.',
        'Then draw a simple text flowchart of recruitment and data collection, from eligible patients to analysis, with a box for exclusions at each step.',
      );
      break;
    case 'section': {
      const s = section;
      body.push(
        `Help me write the ${v(s?.name, 'section name')} section of my paper.`,
        `Study: ${v(p.title, 'working title')}`,
        `Question: ${v(p.question, 'your question')}`,
        `Design: ${v(d?.name ?? p.design, 'design')}`,
        s?.wordTarget ? `Length: about ${s.wordTarget} words (I will check the journal’s limit).` : '',
        '',
        'My outline for this section:',
        v(s?.outline, 'your outline'),
        '',
        'A model example whose structure and tone I like (from a published paper I have read):',
        v(s?.model, 'paste a short model example'),
        '',
        'My own results and details to use:',
        '[[your summary figures only — aggregated and anonymised]]',
        '',
        'Match the structure and tone of the model, but make every detail specific to my study. Don’t repeat the outline word for word. Don’t invent references, numbers or findings: write [Reference] where a citation is needed, and ask me for anything missing.',
      );
      break;
    }
  }
  const standing = [...rules, spellingRule(p.american)];
  return [...body.filter((x) => x !== ''), '', 'Standing rules:', ...standing.map((r) => `- ${r}`)].join('\n').replace(/\n{3,}/g, '\n\n');
}

/** What leaves the app: blanks made readable. */
export const promptForCopy = (text: string) => text.replace(/\[\[([^\]]+)\]\]/g, '[fill in: $1]');

// ---------------------------------------------------------------------------
// one project document
// ---------------------------------------------------------------------------

export interface ProjectBundle {
  project: ResearchProject;
  papers: ResearchPaper[];
  searches: ResearchSearch[];
  sections: ResearchSection[];
  variables: ResearchVariable[];
  outputs: ResearchOutput[];
  tasks: ProtocolTask[];
  openChecks: { stage: number; text: string }[];
}

const UNVERIFIED = '⚠ UNVERIFIED — AI output, not yet checked';

export function projectDocument(b: ProjectBundle, short = false): string {
  const p = b.project;
  const d = designById(p.design);
  const current = [...b.sections].sort((a, c) => a.order - c.order).find((s) => s.status !== 'Final' && s.status !== 'Not started') ?? b.sections.find((s) => s.status === 'Not started');
  const pico = [
    ['Population', p.pico.p],
    [p.framework === 'PECO' ? 'Exposure' : 'Intervention', p.pico.i],
    ['Comparison', p.pico.c],
    ['Primary outcome', p.pico.o],
    ['Secondary outcomes', p.pico.o2],
    ...(p.framework === 'PICOS' ? [['Study design', p.pico.s]] : []),
  ] as [string, string | undefined][];
  const picoTable = ['| Part | Detail |', '|---|---|', ...pico.map(([k, x]) => `| ${k} | ${(x ?? '').replace(/\n/g, ' ') || '—'} |`)].join('\n');
  const out: string[] = [
    `# ${p.title}`,
    `${p.code} · ${d?.name ?? p.design ?? 'design not chosen'} · ${p.status}`,
    '',
    '## Where I am up to',
    `- Stage: ${p.stage} of 8 — ${stageName(p.stage)}`,
    `- Question: ${p.question || '—'}`,
    `- Design: ${d?.name ?? p.design ?? '—'}`,
    current ? `- Current section: ${current.name} (${current.status})` : '',
    p.nextAction ? `- Next action: ${p.nextAction}` : '',
    b.openChecks.length ? `- Open checks: ${b.openChecks.length}` : '',
    '',
    '## PICO',
    `Framework: ${p.framework}`,
    '',
    picoTable,
  ];
  if (short) return out.filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim() + '\n';

  out.push(
    '',
    '## Topic',
    [p.field && `Field: ${p.field}`, p.setting && `Setting: ${p.setting}`, p.role && `My role: ${p.role}`].filter(Boolean).join('  \n') || '—',
    '',
    p.idea ? `**Chosen idea** ${p.ideaValidated ? '' : '(not yet validated by a PubMed search)'}\n\n${p.idea}` : '',
    p.aim ? `\n**Aim:** ${p.aim}` : '',
    '',
    '## Search strings',
    ...b.searches.map((s) => [`### ${s.kind === 'broad' ? 'Broad' : 'Narrow'}`, '```', s.string, '```', s.captures && `Captures: ${s.captures}`, s.misses && `Misses: ${s.misses}`, s.dateRun && `Run on ${s.dateRun}${s.results ? ` — ${s.results} results` : ''}`].filter(Boolean).join('\n')),
    b.searches.length ? '' : '—',
    '',
    '## Scaffold papers',
    ...b.papers.filter((x) => x.isScaffold).map((x) => `- ${x.authors ? `${x.authors}. ` : ''}${x.title}${x.journal ? `. ${x.journal}` : ''}${x.year ? ` ${x.year}` : ''}${x.pmid ? `. PMID ${x.pmid}` : ''}${x.doi ? `. doi:${x.doi}` : ''}${x.readFullText ? ' (read in full)' : ' (NOT yet read in full)'}${x.keyFinding ? `\n  - Finding: ${x.keyFinding}` : ''}${x.limitation ? `\n  - Limitation: ${x.limitation}` : ''}`),
    `Titles and abstracts screened: ${p.screened ?? 0}`,
    '',
    '## The gap',
    p.gap || '—',
    '',
    '## Skeleton',
    ...[...b.sections].sort((a, c) => a.order - c.order).map((s) => `### ${s.name}${s.wordTarget ? ` (~${s.wordTarget} words)` : ''}\n${s.outline ?? ''}`),
    '',
    '## Variables',
    b.variables.length ? ['| Variable | Definition | Type | Units / codes | Outcome |', '|---|---|---|---|---|', ...[...b.variables].sort((a, c) => a.order - c.order).map((x) => `| ${x.name} | ${x.definition ?? ''} | ${x.type ?? ''} | ${x.units ?? ''} | ${x.outcome ?? ''} |`)].join('\n') : '—',
    p.flow ? `\n### Study flow\n\`\`\`\n${p.flow}\n\`\`\`` : '',
    '',
    '## Drafts',
    ...[...b.sections]
      .sort((a, c) => a.order - c.order)
      .filter((s) => (s.draft ?? '').trim())
      .map((s) => `### ${s.name} — ${s.status}${s.status === 'AI draft, unchecked' ? `\n${UNVERIFIED}` : ''}${countPlaceholders(s.draft) ? `\n(${countPlaceholders(s.draft)} [Reference] placeholders left)` : ''}\n\n${s.draft ?? ''}`),
    '',
    '## Saved outputs',
    ...b.outputs.filter((o) => !o.idea).map((o) => `### Stage ${o.stage}: ${o.title} (${o.source})${o.verified ? '' : `\n${UNVERIFIED}`}\n\n${o.text}`),
    '',
    '## Tasks',
    ...b.tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${t.title}${t.due ? ` (due ${t.due})` : ''}`),
    b.tasks.length ? '' : '—',
    '',
    '## Open checks',
    ...b.openChecks.map((c) => `- Stage ${c.stage} (${STAGES[c.stage - 1]?.name}): ${c.text}`),
    b.openChecks.length ? '' : 'None.',
  );
  return out.filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim() + '\n';
}
