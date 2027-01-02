// Residency interview preparation for your research projects.
// Every question and hint here is written for Derm Path; none is copied from a book or question bank.

export type PrepKind = 'study' | 'case' | 'review' | 'other';
export type PrepLevel = 'basic' | 'rigorous';
export type Confidence = 0 | 1 | 2; // not yet · shaky · confident

export interface PrepQuestion {
  id: string;
  level: PrepLevel;
  group: string;
  q: string;
  /** what a strong answer covers */
  covers: string;
  /** only for these kinds of project (all kinds when missing) */
  kinds?: PrepKind[];
  /** only for posters and talks */
  talk?: boolean;
}

export interface PrepAnswer {
  a: string;
  r?: Confidence;
  at: string;
}

export interface InterviewPrep {
  id: string; // meta key: interview:<project id>
  updatedAt: string;
  facts: Record<string, string>;
  answers: Record<string, PrepAnswer>;
  custom: { id: string; q: string; level: PrepLevel; covers?: string }[];
}

export const prepKey = (projectId: string) => `interview:${projectId}`;
export const emptyPrep = (projectId: string): InterviewPrep => ({ id: prepKey(projectId), updatedAt: new Date(0).toISOString(), facts: {}, answers: {}, custom: [] });

export const CONFIDENCE: { r: Confidence; label: string }[] = [
  { r: 0, label: 'Not yet' },
  { r: 1, label: 'Shaky' },
  { r: 2, label: 'Confident' },
];

/** The facts you should know without notes. */
export const FACTS: { key: string; label: string; placeholder: string }[] = [
  { key: 'pitch', label: 'My 30-second summary', placeholder: 'The problem, what we did, what we found and what I did, in four sentences.' },
  { key: 'why', label: 'Why it mattered (the gap)', placeholder: 'What wasn’t known, and why it matters to patients or clinicians.' },
  { key: 'question', label: 'The exact question or aim', placeholder: 'One sentence, as it appears in the paper or abstract.' },
  { key: 'design', label: 'Design, and why this design', placeholder: 'e.g. Retrospective cohort, because the records already existed and we had six months.' },
  { key: 'data', label: 'Who or what was studied, and how many', placeholder: 'Setting, dates, inclusion criteria, final number included.' },
  { key: 'result', label: 'Main result, with the number', placeholder: 'e.g. 38% reached the primary outcome (95% CI 30–46%).' },
  { key: 'meaning', label: 'What it means in practice', placeholder: 'What a dermatologist could do differently, or what still needs study.' },
  { key: 'limits', label: 'The biggest limitation', placeholder: 'The one that matters most, and which way it could bias the result.' },
  { key: 'differently', label: 'What I would do differently', placeholder: 'With hindsight, or with more time or money.' },
  { key: 'role', label: 'Exactly what I did', placeholder: 'Tasks, decisions, hours or months. Be specific: “I extracted data from 212 charts”.' },
  { key: 'team', label: 'Supervisor and team', placeholder: 'Who, how often you met, how tasks were split.' },
  { key: 'output', label: 'Where it went', placeholder: 'Journal or meeting, status and date. Be honest if it stalled.' },
  { key: 'learned', label: 'What it taught me', placeholder: 'A research skill, a clinical lesson, something about how I work.' },
  { key: 'next', label: 'What comes next', placeholder: 'A follow-up question or study I would like to do.' },
];

const Q = (id: string, level: PrepLevel, group: string, q: string, covers: string, extra: Partial<PrepQuestion> = {}): PrepQuestion => ({ id, level, group, q, covers, ...extra });
const CASE: PrepKind[] = ['case'];
const REVIEW: PrepKind[] = ['review'];
const STUDY: PrepKind[] = ['study'];
const DATA: PrepKind[] = ['study', 'review'];

export const QUESTIONS: PrepQuestion[] = [
  // basic: what every interviewer may ask
  Q('b1', 'basic', 'The project', 'Tell me about this project in about a minute.', 'The problem, your question, what you did, the main finding with a number, and your part in it. Stop at one minute.'),
  Q('b2', 'basic', 'The project', 'Why did you choose this topic?', 'What sparked it (a patient, a gap, a mentor), why it matters in dermatology, and why it interested you personally.'),
  Q('b3', 'basic', 'Your role', 'What exactly was your role?', 'Concrete tasks and decisions that were yours, roughly how much time, and what you did alone versus with help. Avoid “I helped with”.'),
  Q('b4', 'basic', 'Results', 'What was the main finding?', 'One sentence with a number: direction, size and how certain. Then one line on what it means.'),
  Q('b5', 'basic', 'Your role', 'Who was on the team, and how did you work together?', 'Supervisor and team members, how often you met, how tasks were shared, and one example of solving a disagreement or delay.'),
  Q('b6', 'basic', 'The project', 'Where is the project now?', 'Status and venue (submitted, accepted, presented), the next step and when. If it stalled, say why and what you learned.'),
  Q('b7', 'basic', 'Reflection', 'What did you learn from doing it?', 'One research skill, one clinical insight and one thing about how you work. Give an example for each.'),
  Q('b8', 'basic', 'Reflection', 'What was the hardest part, and how did you handle it?', 'A specific obstacle (ethics delay, missing data, rejection), what you did about it, and how it turned out.'),
  Q('b9', 'basic', 'Reflection', 'How does this project connect to your interest in dermatology?', 'A link between the topic or the skills and the kind of dermatologist you want to be. Keep it genuine.'),
  Q('b10', 'basic', 'Reflection', 'Would you like to do research in residency? What would you study next?', 'A realistic follow-up question growing out of this project, and how you would fit research around clinical work.'),
  Q('c1', 'basic', 'Case report', 'Why was this case worth publishing?', 'What was unusual (rare disease, new presentation, unexpected response or side effect) and the lesson for other clinicians.', { kinds: CASE }),
  Q('c2', 'basic', 'Case report', 'What is the take-home message for a clinician?', 'One or two sentences a busy dermatologist should remember.', { kinds: CASE }),
  Q('t1', 'basic', 'Presentation', 'What questions did the audience or judges ask, and how did you answer?', 'A real question you were asked, your answer, and what you would say now.', { talk: true }),
  Q('t2', 'basic', 'Presentation', 'How did you decide what to put on the poster or slides?', 'The single message you built it around, what you left out and why, and the figure that carried the result.', { talk: true }),

  // rigorous: testing whether you really know the work
  Q('r1', 'rigorous', 'Methods', 'Why this design rather than a stronger one?', 'The design you would ideally use, why it wasn’t feasible (time, money, numbers, ethics), and what you gave up by choosing this one.', { kinds: STUDY }),
  Q('r2', 'rigorous', 'Methods', 'How were participants selected, and who was left out?', 'Inclusion and exclusion criteria, where selection bias could creep in, and who your results may not apply to.', { kinds: STUDY }),
  Q('r3', 'rigorous', 'Methods', 'How was the main outcome defined and measured?', 'The exact definition, who measured it and when, whether the scale is validated, and whether assessors knew the exposure.', { kinds: STUDY }),
  Q('r4', 'rigorous', 'Methods', 'How was the sample size decided?', 'A power calculation and its assumptions, or honestly a convenience sample — and what that means for precision.', { kinds: STUDY }),
  Q('r5', 'rigorous', 'Results', 'Which statistical tests did you use, and why those?', 'Each test matched to the type of data (categorical, continuous, paired, time to event), who ran the analysis, and one assumption you checked.', { kinds: DATA }),
  Q('r6', 'rigorous', 'Critical thinking', 'What else could explain your result?', 'Two named confounders, how you dealt with them (restriction, matching, adjustment), and what confounding may remain. Consider chance and bias too.', { kinds: STUDY }),
  Q('r7', 'rigorous', 'Results', 'Explain your p-value or confidence interval in plain words.', 'What the interval actually tells you, the difference between statistical and clinical importance, and whether your effect is big enough to matter.', { kinds: DATA }),
  Q('r8', 'rigorous', 'Critical thinking', 'Is this association or causation?', 'Why your design can or can’t show cause, and what evidence (timing, dose–response, consistency, plausibility) would strengthen a causal claim.', { kinds: STUDY }),
  Q('r9', 'rigorous', 'Methods', 'How much data was missing, and what did you do about it?', 'How much, why it was missing, how you handled it (complete case, imputation), and whether it could change the answer.', { kinds: STUDY }),
  Q('r10', 'rigorous', 'Critical thinking', 'What is the biggest limitation, and how does it change your conclusion?', 'Not a list: the one limitation that matters most, which direction it could push the result, and how you softened your conclusion because of it.'),
  Q('r11', 'rigorous', 'Critical thinking', 'How do your findings compare with what was already published?', 'Two or three key papers you can name, whether you agree, and a reasoned explanation for any difference.'),
  Q('r12', 'rigorous', 'Critical thinking', 'If your result is true, what should a dermatologist do differently?', 'A concrete change in practice, or why the evidence isn’t strong enough yet and what study would settle it.'),
  Q('r13', 'rigorous', 'Methods', 'What ethical approval and consent did the project need?', 'Which committee approved it, whether consent was taken or waived and why, and how patient data were anonymised and stored.'),
  Q('r14', 'rigorous', 'Reflection', 'With unlimited time and funding, how would you redo it?', 'The ideal design, sample and outcome — showing you know what the gold standard would be.'),
  Q('r15', 'rigorous', 'Critical thinking', 'A reviewer says your sample is too small to conclude anything. How do you respond?', 'Acknowledge it, point to the confidence interval and what it rules out, and explain what the study still adds (e.g. a signal or a baseline for a larger study).', { kinds: DATA }),
  Q('c3', 'rigorous', 'Case report', 'Walk me through your differential diagnosis.', 'The main differentials in order, the features for and against each, and what finally made the diagnosis.', { kinds: CASE }),
  Q('c4', 'rigorous', 'Case report', 'How was the diagnosis confirmed?', 'Histology, immunofluorescence, imaging or laboratory tests, and how certain the diagnosis is.', { kinds: CASE }),
  Q('c5', 'rigorous', 'Case report', 'How did you obtain consent and protect the patient’s identity?', 'Written consent for publication, how photographs were de-identified, and the journal’s requirements.', { kinds: CASE }),
  Q('c6', 'rigorous', 'Case report', 'How do you know it was new? How did you search the literature?', 'Databases and search terms used, how many similar cases you found, and how yours differs.', { kinds: CASE }),
  Q('v1', 'rigorous', 'Review', 'What was your search strategy?', 'The databases, the key terms and date limits, who designed it, and how you reported it (PRISMA flow).', { kinds: REVIEW }),
  Q('v2', 'rigorous', 'Review', 'How was screening done, and how were disagreements settled?', 'Independent screening by two people, how conflicts were resolved, and how many records reached each stage.', { kinds: REVIEW }),
  Q('v3', 'rigorous', 'Review', 'How did you assess risk of bias?', 'The tool you used and why it suits the study designs, and what the overall risk of bias was.', { kinds: REVIEW }),
  Q('v4', 'rigorous', 'Review', 'Was pooling the results appropriate?', 'Clinical and statistical heterogeneity (e.g. I²), fixed versus random effects, or why you chose a narrative synthesis.', { kinds: REVIEW }),
  Q('v5', 'rigorous', 'Review', 'Did you register a protocol, and did anything change from it?', 'Registration (e.g. PROSPERO) before starting, and any deviations with reasons.', { kinds: REVIEW }),
  Q('v6', 'rigorous', 'Review', 'Could publication bias affect your conclusions?', 'How you looked for it (funnel plot, grey literature, trial registries) and how it could shift the result.', { kinds: REVIEW }),
  Q('x1', 'rigorous', 'Curveballs', 'If I read your paper tonight, what weakness would I find?', 'An honest weakness you have already thought through, and how you addressed or would address it. Shows ownership, not defensiveness.'),
  Q('x2', 'rigorous', 'Curveballs', 'Is there anything in your paper you now disagree with?', 'A point you would phrase more carefully or analyse differently now, showing you kept thinking after it was done.'),
  Q('x3', 'rigorous', 'Curveballs', 'Explain your project to a patient with no medical background.', 'No jargon, under 30 seconds, and why it matters to someone like them.'),
];

export function questionsFor(kind: PrepKind, talk: boolean, custom: InterviewPrep['custom'] = []): PrepQuestion[] {
  const base = QUESTIONS.filter((q) => (!q.kinds || q.kinds.includes(kind)) && (!q.talk || talk));
  return [...base, ...custom.map((c) => ({ id: c.id, level: c.level, group: 'My own questions', q: c.q, covers: c.covers ?? '' }))];
}

/** Numbered lines (“1. …” or “1) …”) from a reply, e.g. a mock interview. Lines under them become the hint. */
export function parseNumberedQuestions(text: string): { q: string; covers?: string }[] {
  const out: { q: string; covers?: string }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const m = line.match(/^\**\s*(?:Q\s*)?\d{1,2}[.)]\s*\**\s*(.+)$/i);
    if (m) out.push({ q: m[1].replace(/\*\*/g, '').trim() });
    else if (out.length && line && !out[out.length - 1].covers) out[out.length - 1].covers = line.replace(/^[-–•*]\s*/, '').replace(/^(strong answer|a strong answer|covers)\s*[:—-]\s*/i, '').replace(/\*\*/g, '').trim();
  }
  return out.filter((x) => x.q.length > 5);
}

export function mockInterviewPrompt(title: string, facts: Record<string, string>, american: boolean): string {
  const known = FACTS.filter((f) => facts[f.key]?.trim()).map((f) => `- ${f.label}: ${facts[f.key].trim()}`);
  return [
    'Act as a member of a dermatology residency interview panel. I am a candidate and this research project is on my CV.',
    '',
    `Project: ${title}`,
    ...(known.length ? ['What I have written about it:', ...known] : ['I have not written any notes about it yet.']),
    '',
    'Ask me 8 questions about this project, from easy to hard. Include questions that would show whether I really did the work and understand the methods, the statistics and the limitations. Make them specific to this project, not generic.',
    'Number each question (1. to 8.). Under each, add one line starting “Strong answer:” saying what a strong answer must include.',
    'Use only the facts above. Do not invent results, numbers or references; if a detail is missing, ask me about it.',
    american ? 'Use American spelling.' : 'Use British spelling.',
  ].join('\n');
}

export function prepSheet(title: string, p: InterviewPrep, qs: PrepQuestion[]): string {
  const lines = [`# Interview prep: ${title}`, ''];
  lines.push('## Know it cold', '');
  for (const f of FACTS) if (p.facts[f.key]?.trim()) lines.push(`**${f.label}:** ${p.facts[f.key].trim()}`, '');
  for (const level of ['basic', 'rigorous'] as const) {
    lines.push(`## ${level === 'basic' ? 'Basic' : 'In-depth'} questions`, '');
    for (const q of qs.filter((x) => x.level === level)) {
      const a = p.answers[q.id];
      lines.push(`### ${q.q}`);
      if (a?.r !== undefined) lines.push(`_${CONFIDENCE[a.r].label}_`);
      lines.push('', a?.a?.trim() || '_Not answered yet._', '');
    }
  }
  return lines.join('\n');
}
