import Anthropic from '@anthropic-ai/sdk';
import { cap, IN_ARTIFACT } from './platform';

/** Inside Claude: ask Claude directly (no API key) and get JSON back. */
async function askClaude<T>(prompt: string, schema: object, tier: 'default' | 'complex'): Promise<T> {
  const sample = cap('sample');
  if (!sample) throw new Error('Asking Claude isn’t available in this view.');
  try {
    return (await sample.json(`${prompt}\n\nReply with only a JSON value matching this JSON Schema:\n${JSON.stringify(schema)}`, { modelTier: tier })) as T;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    throw new Error(code === 'rate_limited' ? 'Claude is busy — wait a moment and try again.' : code === 'not_granted' ? 'Asking Claude was turned off for this app.' : 'Claude couldn’t answer — please try again.');
  }
}

/**
 * Inside Claude: a plain-text answer (research prompts). Uses the viewer's own Claude
 * plan; called only when they tap "Ask Claude here". Errors carry any partial text,
 * so nothing they asked for is lost.
 */
export class AskClaudeError extends Error {
  constructor(
    message: string,
    public code: string,
    public partial = '',
  ) {
    super(message);
  }
}
export async function askClaudeText(prompt: string, opts: { onText?: (text: string) => void; signal?: AbortSignal } = {}): Promise<string> {
  const sample = cap('sample');
  if (!sample) throw new AskClaudeError('Asking Claude isn’t available in this view. Use Copy prompt instead.', 'unavailable');
  try {
    const r = (await sample(prompt, { modelTier: 'default', cache: false, signal: opts.signal, onText: opts.onText ? ({ text }: { text: string }) => opts.onText!(text) : undefined })) as { text: string; truncated?: boolean };
    return r.truncated ? `${r.text}\n\n[The answer was cut off here.]` : r.text;
  } catch (e) {
    const err = e as { code?: string; text?: string; name?: string };
    if (err?.name === 'AbortError') throw new AskClaudeError('Stopped.', 'aborted', err.text ?? '');
    const code = err?.code ?? 'error';
    const msg =
      code === 'rate_limited'
        ? 'Claude is busy or your usage limit was reached. Wait a while, or use Copy prompt with another tool.'
        : code === 'not_granted'
          ? 'Asking Claude was declined for this app. You can still use Copy prompt.'
          : 'Claude couldn’t answer this time. Your text is safe; try again or use Copy prompt.';
    throw new AskClaudeError(msg, code, err?.text ?? '');
  }
}

/** Whether question drafting can run here: inside Claude it always can (no key needed). */
export const aiBuiltIn = () => IN_ARTIFACT && !!cap('sample');

export interface DraftQuestion {
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** only when generated from textbook pages */
  sourcePage?: number;
  sourceQuote?: string;
}

const SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stem: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correctIndex: { type: 'integer' },
          explanation: { type: 'string' },
          sourcePage: { type: 'integer' },
          sourceQuote: { type: 'string' },
        },
        required: ['stem', 'options', 'correctIndex', 'explanation', 'sourcePage', 'sourceQuote'],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
} as const;

/**
 * Drafts MCQs for a topic by calling the Claude API directly from the browser.
 * The key is supplied by the user and kept in localStorage only.
 */
export async function generateQuestions(opts: {
  apiKey: string;
  topic: string;
  section: string;
  count: number;
  difficulty: string;
  focus?: string;
  /** Text of the user's own textbook pages, with [Page N] markers. When given, questions must come only from it. */
  sourceText?: string;
  sourceLabel?: string;
}): Promise<DraftQuestion[]> {

  const common = [
    `Topic: ${opts.topic} (section: ${opts.section}).`,
    `Difficulty: ${opts.difficulty}.`,
    opts.focus ? `Focus on: ${opts.focus}.` : '',
    'Each question should have a clinical vignette or a clear stem, exactly 5 plausible options, one correct answer (correctIndex is 0-based), and a concise explanation of why the answer is correct and why key distractors are wrong.',
  ];
  const prompt = opts.sourceText
    ? [
        `Below are pages from the reader's own copy of ${opts.sourceLabel ?? 'a dermatology textbook'}, provided for their personal study. Each page starts with a [Page N] marker.`,
        `Write ${opts.count} single-best-answer multiple-choice questions for a dermatology trainee that test facts stated in these pages.`,
        ...common,
        'Rules:',
        '- Base every question and its correct answer only on what these pages say. Do not test facts that are not in the text.',
        '- Spread the questions across the pages rather than clustering on one.',
        '- sourcePage: the number from the [Page N] marker of the page that supports the answer.',
        '- sourceQuote: one short passage (one or two sentences, max ~40 words) copied character-for-character from that page that supports the correct answer. Do not paraphrase, fix typos, or join text from different places.',
        '- The explanation should say why the answer is right in your own words; the quote is shown separately.',
        '',
        '<pages>',
        opts.sourceText,
        '</pages>',
      ].join('\n')
    : [
        `Write ${opts.count} original single-best-answer multiple-choice questions for a dermatology trainee preparing for board/specialty exams.`,
        ...common,
        'Write everything in your own words. Set sourcePage to 0 and sourceQuote to an empty string.',
      ]
        .filter(Boolean)
        .join('\n');

  if (IN_ARTIFACT) {
    const parsed = await askClaude<{ questions: DraftQuestion[] }>(prompt, SCHEMA, 'complex');
    return tidy(parsed.questions ?? []);
  }
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true });
  // streamed: textbook page ranges can make long requests
  const response = await client.beta.messages
    .stream({
      model: 'claude-opus-5-5',
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    })
    .finalMessage();

  if (response.stop_reason === 'refusal') {
    throw new Error('The model declined this request. Try rephrasing the topic or focus.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('The response was cut off. Try asking for fewer questions.');
  }

  const text = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('');
  let parsed: { questions: DraftQuestion[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Could not read the generated questions. Please try again.');
  }
  return tidy(parsed.questions ?? []);
}

function tidy(qs: DraftQuestion[]): DraftQuestion[] {
  return qs
    .filter((q) => q.stem && Array.isArray(q.options) && q.options.length >= 2)
    .map((q) => ({
      ...q,
      correctIndex: Math.min(Math.max(0, q.correctIndex), q.options.length - 1),
    }));
}

/**
 * Picks the exact sentence(s) in the given book pages that support a question's answer.
 * Returns null if none of the pages covers it.
 */
export async function findQuote(opts: {
  apiKey: string;
  question: string;
  answer: string;
  pages: { ref: string; text: string }[];
}): Promise<{ ref: string; quote: string } | null> {
  const prompt = [
    'Below are pages from the reader\'s own textbooks, each starting with a [ref] marker, and a study question with its answer.',
    'Find the passage on these pages that best supports the answer.',
    'Return its ref and the passage copied character-for-character (one or two sentences, max ~50 words). Do not paraphrase, fix typos, or join text from different places.',
    'If none of the pages supports the answer, set found to false.',
    '',
    `<question>${opts.question}</question>`,
    `<answer>${opts.answer}</answer>`,
    '<pages>',
    ...opts.pages.map((p) => `[${p.ref}]\n${p.text}`),
    '</pages>',
  ].join('\n');
  const QUOTE_SCHEMA = {
    type: 'object',
    properties: { found: { type: 'boolean' }, ref: { type: 'string' }, quote: { type: 'string' } },
    required: ['found', 'ref', 'quote'],
    additionalProperties: false,
  };
  if (IN_ARTIFACT) {
    const r = await askClaude<{ found: boolean; ref: string; quote: string }>(prompt, QUOTE_SCHEMA, 'default');
    return r?.found && r.quote ? { ref: r.ref, quote: r.quote } : null;
  }
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true });
  const response = await client.beta.messages
    .stream({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { found: { type: 'boolean' }, ref: { type: 'string' }, quote: { type: 'string' } },
            required: ['found', 'ref', 'quote'],
            additionalProperties: false,
          },
        },
      },
      messages: [{ role: 'user', content: prompt }],
    })
    .finalMessage();
  if (response.stop_reason === 'refusal') throw new Error('The model declined this request.');
  const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const r = JSON.parse(text) as { found: boolean; ref: string; quote: string };
  return r.found && r.quote ? { ref: r.ref, quote: r.quote } : null;
}

export function describeApiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Invalid API key. Check it in Settings.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key does not have permission for this request.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited — wait a moment and try again.';
  if (e instanceof Anthropic.BadRequestError) return `Bad request: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the Anthropic API. Check your connection.';
  if (e instanceof Anthropic.APIError) return `API error ${e.status ?? ''}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return 'Unknown error';
}
