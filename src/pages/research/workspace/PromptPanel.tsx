import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getMeta } from '../../../db/db';
import { toast } from '../../../components/Toast';
import { askClaudeText, AskClaudeError } from '../../../lib/anthropic';
import { cap, IN_ARTIFACT } from '../../../lib/platform';
import { DEFAULT_RULES, promptForCopy } from '../../../lib/researchPrompts';
import { copyText } from '../../../lib/utils';
import { PasteResult, saveOutput, useShareGuard } from './common';

export const useRules = () => useLiveQuery(() => getMeta<string[]>('researchRules', DEFAULT_RULES), []) ?? DEFAULT_RULES;

/** Prompt text with [[blanks]] highlighted. */
function PromptText({ text }: { text: string }) {
  const parts: ReactNode[] = text.split(/(\[\[[^\]]+\]\])/g).map((p, i) =>
    p.startsWith('[[') ? (
      <mark key={i} className="rounded bg-amber-200 px-1 text-amber-950 dark:bg-amber-700 dark:text-amber-50">
        fill in: {p.slice(2, -2)}
      </mark>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
  return <>{parts}</>;
}

export default function PromptPanel({ projectId, stage, title, prompt, onUse }: { projectId: string; stage: number; title: string; prompt: string; onUse?: (text: string, mode: 'insert' | 'replace') => void }) {
  const { guard, dialog } = useShareGuard();
  const [pasting, setPasting] = useState(false);
  const [answer, setAnswer] = useState<{ text: string; done: boolean; error?: string } | null>(null);
  const [, rerender] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const f = () => rerender((n) => n + 1);
    window.addEventListener('dermpath-caps', f);
    return () => {
      window.removeEventListener('dermpath-caps', f);
      abort.current?.abort();
    };
  }, []);
  const blanks = (prompt.match(/\[\[/g) ?? []).length;
  const canAsk = IN_ARTIFACT && !!cap('sample');

  const copy = () => guard(projectId, promptForCopy(prompt), async (t) => toast((await copyText(t)) ? 'Prompt copied — paste it into your AI tool' : 'Copy failed'), 'Copy prompt');

  const ask = () =>
    guard(
      projectId,
      promptForCopy(prompt),
      async (t) => {
        abort.current?.abort();
        const ctl = (abort.current = new AbortController());
        setAnswer({ text: '', done: false });
        try {
          const text = await askClaudeText(t, { signal: ctl.signal, onText: (x) => setAnswer({ text: x, done: false }) });
          setAnswer({ text, done: true });
          await saveOutput({ projectId, stage, title, text, source: 'Claude' });
          toast('Saved to this stage as unverified');
        } catch (e) {
          const err = e instanceof AskClaudeError ? e : new AskClaudeError('Claude couldn’t answer.', 'error');
          setAnswer((a) => ({ text: err.partial || a?.text || '', done: true, error: err.message }));
          if ((err.partial || '').trim()) await saveOutput({ projectId, stage, title: `${title} (partial)`, text: err.partial, source: 'Claude' });
        }
      },
      'Ask Claude',
    );

  return (
    <section aria-label="Prompt" className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="font-display text-lg">Prompt: {title}</h3>
        {blanks > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">{blanks} blank{blanks === 1 ? '' : 's'} to fill</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-[44px]" onClick={copy}>Copy prompt</button>
        {canAsk && (
          <button className="btn-secondary min-h-[44px]" onClick={ask} disabled={!!answer && !answer.done}>
            Ask Claude here
          </button>
        )}
        <button className="btn-ghost min-h-[44px]" onClick={() => setPasting(true)}>Paste a result</button>
      </div>
      {canAsk && <p className="muted mt-1.5 text-xs">“Ask Claude here” uses your own Claude plan’s usage. It runs only when you tap it and sends only this prompt.</p>}
      <details className="mt-3">
        <summary className="muted min-h-[32px] cursor-pointer text-sm">Show prompt</summary>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 font-sans text-[13px] leading-relaxed dark:bg-slate-800/50">
          <PromptText text={prompt} />
        </pre>
      </details>

      {answer && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/30" aria-live="polite">
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            ⚠ Claude’s answer — unverified {!answer.done && <span className="muted font-normal">writing…</span>}
            {!answer.done && <button className="btn-ghost btn-sm ml-auto" onClick={() => abort.current?.abort()}>Stop</button>}
          </div>
          {answer.error && <p className="mb-2 text-sm text-rose-700 dark:text-rose-300">{answer.error}</p>}
          <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm">{answer.text || (answer.done ? '' : 'Thinking…')}</div>
          {answer.done && answer.text && (
            <div className="mt-3 flex flex-wrap gap-2">
              {onUse && (
                <>
                  <button className="btn-secondary btn-sm min-h-[40px]" onClick={() => onUse(answer.text, 'insert')}>Insert into draft</button>
                  <button className="btn-secondary btn-sm min-h-[40px]" onClick={() => onUse(answer.text, 'replace')}>Replace draft</button>
                </>
              )}
              <button className="btn-ghost btn-sm min-h-[40px]" onClick={async () => toast((await copyText(answer.text)) ? 'Copied' : 'Copy failed')}>Copy answer</button>
              <button className="btn-ghost btn-sm min-h-[40px]" onClick={() => setAnswer(null)}>Close</button>
            </div>
          )}
        </div>
      )}
      {pasting && <PasteResult projectId={projectId} stage={stage} defaultTitle={title} onClose={() => setPasting(false)} />}
      {dialog}
    </section>
  );
}
