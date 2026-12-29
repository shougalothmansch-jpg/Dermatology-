import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MicButton from '../../components/MicButton';
import { toast } from '../../components/Toast';
import { Card, Empty, ProgressBar } from '../../components/ui';
import { db } from '../../db/db';
import type { Question } from '../../db/types';
import {
  allProgress,
  answerMatches,
  buildLesson,
  getProgress,
  resetProgress,
  saveProgress,
  STAGES,
  type FoundationProgress,
  type Lesson,
  type LessonItem,
} from '../../lib/foundations';
import { cx, shuffle } from '../../lib/utils';
import { blankQuestion } from './QuestionForm';
import type { StudyData } from './useStudyData';

/** Foundations: learn a topic from the definition upwards, one book sentence and one question at a time. */
export default function Foundations({ data }: { data: StudyData }) {
  const [params, setParams] = useSearchParams();
  const topicId = params.get('topic') ?? '';
  const topic = topicId ? data.topicById.get(topicId) : undefined;
  const open = (id: string) => setParams(id ? { tab: 'foundations', topic: id } : { tab: 'foundations' }, { replace: false });

  if (topic) return <LessonRunner key={topic.id} data={data} topicId={topic.id} onExit={() => open('')} />;
  return <TopicPicker data={data} onOpen={open} />;
}

// ---------------------------------------------------------------------------

function TopicPicker({ data, onOpen }: { data: StudyData; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const progress = useMemo(() => allProgress(), []);
  const linked = data.topics.filter((t) => t.pages?.length);
  const needle = q.trim().toLowerCase();
  const recent = Object.entries(progress)
    .filter(([id, p]) => data.topicById.get(id)?.pages?.length && !p.mastered)
    .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
    .slice(0, 3);

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">🧱 Foundations</h2>
        <p className="muted mt-1 text-sm">
          Learn a disease from the very beginning. Each step shows one sentence from your own textbook, then asks you about it, building up in order:
        </p>
        <ol className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {STAGES.map((s, i) => (
            <li key={s.id} className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
              {i + 1}. {s.label}
            </li>
          ))}
        </ol>
        <p className="muted mt-2 text-xs">Every few steps it re-asks something you learnt earlier, and anything you miss comes back until you get it. It ends with a mastery round on the whole topic.</p>
      </Card>

      {recent.length > 0 && (
        <Card title="Continue">
          <div className="space-y-2">
            {recent.map(([id, p]) => (
              <button key={id} className="flex w-full items-center gap-3 rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => onOpen(id)}>
                <span className="flex-1 font-medium">{data.topicById.get(id)?.name}</span>
                <span className="muted text-xs">{p.done.length} stages done</span>
                <span className="text-brand-600">Continue →</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {linked.length === 0 ? (
        <Empty title="No topics are linked to textbook pages yet">
          Foundations teaches from your own books. Add your textbook PDFs in <b>Textbooks</b>, then use <b>Topics from chapters</b> so each topic knows its pages.
        </Empty>
      ) : (
        <Card title="Choose a topic">
          <input className="input mb-3" placeholder="Search topics…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="space-y-4">
            {data.grouped.map((g) => {
              const ts = g.topics.filter((t) => t.pages?.length && (!needle || t.name.toLowerCase().includes(needle)));
              if (!ts.length) return null;
              return (
                <div key={g.section.id}>
                  <div className="muted mb-1 text-xs font-semibold uppercase tracking-wide">{g.section.name}</div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {ts.map((t) => {
                      const p = progress[t.id];
                      return (
                        <button key={t.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => onOpen(t.id)}>
                          <span className="flex-1">{t.name}</span>
                          {p?.mastered ? <span className="text-xs text-emerald-600">✓ mastered</span> : p?.done.length ? <span className="muted text-xs">{p.done.length} stages</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          {linked.length < data.topics.length && (
            <p className="muted mt-3 text-xs">{data.topics.length - linked.length} topics aren’t linked to textbook pages yet, so they aren’t listed.</p>
          )}
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

type Step =
  | { t: 'intro'; stage: number }
  | { t: 'learn'; item: LessonItem }
  | { t: 'ask'; item: LessonItem; review?: boolean }
  | { t: 'stageDone'; stage: number }
  | { t: 'masteryIntro' }
  | { t: 'finish' };

/** The plan for one stage: introduce, then teach→ask each sentence, with a look back after each new one. */
function stagePlan(lesson: Lesson, s: number, earlier: LessonItem[]): Step[] {
  const { items, stage } = lesson.stages[s];
  const id = STAGES.indexOf(stage); // stages are numbered by STAGES, like items
  const steps: Step[] = [{ t: 'intro', stage: id }];
  const learnt = [...earlier];
  items.forEach((item, k) => {
    steps.push({ t: 'learn', item }, { t: 'ask', item });
    // build up: after each new fact, re-ask one learnt earlier (favouring this stage)
    const pool = k > 0 ? items.slice(0, k) : learnt.slice(-6);
    if (pool.length) steps.push({ t: 'ask', item: pool[Math.floor(Math.random() * pool.length)], review: true });
    learnt.push(item);
  });
  steps.push({ t: 'stageDone', stage: id });
  return steps;
}

function LessonRunner({ data, topicId, onExit }: { data: StudyData; topicId: string; onExit: () => void }) {
  const topic = data.topicById.get(topicId)!;
  const [lesson, setLesson] = useState<Lesson | null | undefined>(undefined);
  const [progress, setProgress] = useState<FoundationProgress>(() => getProgress(topicId));
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(0);
  const books = useLiveQuery(async () => {
    const files = await db.pdfs.toArray();
    const tbs = await db.textbooks.toArray();
    return new Map(files.map((f) => [f.id, { name: tbs.find((t) => t.id === f.textbookId)?.name ?? f.name, offset: f.pageOffset ?? 0 }]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    // wrong options for "which disease…" blanks: neighbours in the same section first
    const rest = data.topics.filter((t) => t.id !== topicId);
    const others = [...rest.filter((t) => t.sectionId === topic.sectionId), ...rest.filter((t) => t.sectionId !== topic.sectionId)].map((t) => t.name);
    buildLesson(topic, others)
      .then((l) => !cancelled && setLesson(l))
      .catch(() => !cancelled && setLesson(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  const update = (p: FoundationProgress) => {
    setProgress(p);
    saveProgress(topicId, p);
  };

  /** Where to start: the first stage not yet passed, else the mastery round. */
  const begin = (l: Lesson, p: FoundationProgress) => {
    const s = l.stages.findIndex((st) => !p.done.includes(st.stage.id));
    if (s >= 0) {
      const earlier = l.stages.slice(0, s).flatMap((st) => st.items);
      setSteps(stagePlan(l, s, earlier));
    } else if (!p.mastered) {
      setSteps([{ t: 'masteryIntro' }, ...shuffle(l.stages.flatMap((st) => st.items)).map((item) => ({ t: 'ask' as const, item })), { t: 'finish' }]);
    } else setSteps([{ t: 'finish' }]);
    setI(0);
  };

  useEffect(() => {
    if (lesson) begin(lesson, progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson]);

  const top = useRef<HTMLDivElement>(null);
  const retries = useRef(new Map<string, number>());
  const [sureRestart, setSureRestart] = useState(false);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [i]);

  if (lesson === undefined)
    return (
      <Card>
        <div className="muted text-sm">Reading {topic.name} in your textbooks…</div>
      </Card>
    );
  if (!lesson)
    return (
      <Card>
        <Back onExit={onExit} />
        <Empty title="Not enough text for this topic">
          Its textbook pages aren’t searchable yet (still indexing, or a scanned PDF without text). Try again once indexing finishes in <b>Textbooks</b>, or pick another topic.
        </Empty>
      </Card>
    );

  const step = steps[i];
  const next = () => setI((n) => Math.min(n + 1, steps.length - 1));
  const totalItems = lesson.stages.reduce((n, s) => n + s.items.length, 0);
  const known = new Set(progress.known);
  const currentStage = step && 'stage' in step ? step.stage : step && 'item' in step ? step.item.stage : -1;

  const onAnswer = (item: LessonItem, correct: boolean) => {
    if (correct) {
      if (!known.has(item.id)) update({ ...progress, known: [...progress.known, item.id] });
    } else {
      // try it again a couple of steps later (at most twice per round, so one hard question can't loop forever)
      const tries = retries.current.get(item.id) ?? 0;
      if (tries >= 2) return;
      retries.current.set(item.id, tries + 1);
      setSteps((s) => {
        const copy = [...s];
        let at = Math.min(i + 3, copy.length - 1);
        while (at < copy.length - 1 && copy[at - 1]?.t === 'learn') at++; // never between reading a fact and its question
        copy.splice(at, 0, { t: 'ask', item, review: true });
        return copy;
      });
    }
  };

  const stageIndex = lesson.stages.findIndex((st) => STAGES.indexOf(st.stage) === currentStage);

  return (
    <div className="space-y-3" ref={top}>
      <div className="flex flex-wrap items-center gap-2">
        <Back onExit={onExit} />
        <h2 className="flex-1 text-lg font-semibold">{topic.name}</h2>
        <button
          className="btn-ghost text-xs"
          onClick={() => {
            // pop-up questions don't work inside Claude: ask for a second tap instead
            if (!sureRestart) {
              setSureRestart(true);
              setTimeout(() => setSureRestart(false), 4000);
              return;
            }
            setSureRestart(false);
            resetProgress(topicId);
            const fresh = { done: [], known: [], updatedAt: '' };
            setProgress(fresh);
            begin(lesson, fresh);
          }}
        >
          {sureRestart ? 'Tap again to start over' : '↺ Start over'}
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {lesson.stages.map((st, k) => {
          const done = progress.done.includes(st.stage.id);
          return (
            <span
              key={st.stage.id}
              className={cx(
                'rounded-full px-2 py-0.5 text-xs',
                k === stageIndex ? 'bg-brand-600 text-white' : done ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'bg-slate-100 text-slate-500 dark:bg-slate-800',
              )}
            >
              {done ? '✓ ' : ''}
              {st.stage.label}
            </span>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <ProgressBar value={(known.size / Math.max(1, totalItems)) * 100} className="flex-1" />
        <span className="muted text-xs">
          {known.size}/{totalItems} facts
        </span>
      </div>

      {step?.t === 'intro' && (
        <Card>
          <div className="muted text-xs font-semibold uppercase tracking-wide">
            Stage {stageIndex + 1} of {lesson.stages.length}
          </div>
          <h3 className="mt-1 text-xl font-semibold">{STAGES[step.stage].label}</h3>
          <p className="mt-2">{STAGES[step.stage].intro}</p>
          <p className="muted mt-1 text-sm">{lesson.stages[stageIndex].items.length} facts from your textbook.</p>
          <button className="btn-primary mt-4" onClick={next}>
            Start →
          </button>
        </Card>
      )}

      {step?.t === 'learn' && (
        <Card>
          <div className="muted text-xs font-semibold uppercase tracking-wide">Learn · {STAGES[step.item.stage].label}</div>
          <Quote item={step.item} book={books?.get(step.item.fileId)} />
          <p className="muted mt-3 text-sm">Read it carefully — I’ll ask you about it next.</p>
          <button className="btn-primary mt-3" onClick={next}>
            I’ve read it →
          </button>
        </Card>
      )}

      {step?.t === 'ask' && <Ask key={i} item={step.item} review={step.review} book={books?.get(step.item.fileId)} onAnswer={(c) => onAnswer(step.item, c)} onNext={next} />}

      {step?.t === 'stageDone' && (
        <Card>
          <h3 className="text-xl font-semibold">✓ {STAGES[step.stage].label} done</h3>
          <p className="muted mt-1 text-sm">
            {(() => {
              const nxt = lesson.stages[stageIndex + 1];
              return nxt ? `Next up: ${nxt.stage.label.toLowerCase()}.` : 'That’s every stage — next is the mastery round on the whole topic.';
            })()}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="btn-primary"
              onClick={() => {
                const p = { ...progress, done: [...new Set([...progress.done, STAGES[step.stage].id])] };
                update(p);
                begin(lesson, p);
              }}
            >
              Continue →
            </button>
            <button
              className="btn-secondary"
              onClick={() => {
                update({ ...progress, done: [...new Set([...progress.done, STAGES[step.stage].id])] });
                onExit();
              }}
            >
              Save and stop here
            </button>
          </div>
        </Card>
      )}

      {step?.t === 'masteryIntro' && (
        <Card>
          <h3 className="text-xl font-semibold">Mastery round</h3>
          <p className="mt-2">Everything from {topic.name}, mixed together and without the reading first. Anything you miss comes back at the end.</p>
          <button className="btn-primary mt-4" onClick={next}>
            Start →
          </button>
        </Card>
      )}

      {step?.t === 'finish' && <Finish lesson={lesson} topicName={topic.name} progress={progress} onSave={update} onExit={onExit} onRedo={() => begin(lesson, { ...progress, mastered: false })} />}
    </div>
  );
}

function Back({ onExit }: { onExit: () => void }) {
  return (
    <button className="btn-ghost text-sm" onClick={onExit}>
      ← Topics
    </button>
  );
}

function Quote({ item, book }: { item: LessonItem; book?: { name: string; offset: number } }) {
  return (
    <figure className="mt-2">
      <blockquote className="border-l-4 border-brand-500 pl-3 text-base leading-relaxed">{item.sentence}</blockquote>
      <figcaption className="muted mt-1 text-xs">
        — {book?.name ?? 'Your textbook'}, p. {item.page + (book?.offset ?? 0)}
      </figcaption>
    </figure>
  );
}

function Ask({ item, review, book, onAnswer, onNext }: { item: LessonItem; review?: boolean; book?: { name: string; offset: number }; onAnswer: (correct: boolean) => void; onNext: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<boolean | null>(null);
  const [revealed, setRevealed] = useState(false);
  const q = item.q;

  const settle = (correct: boolean) => {
    setResult(correct);
    onAnswer(correct);
  };

  const label = `${review ? 'Look back' : 'Check'} · ${STAGES[item.stage].label}`;

  return (
    <Card>
      <div className="muted text-xs font-semibold uppercase tracking-wide">{label}</div>

      {q ? (
        <>
          <p className="mt-2 text-base">{q.stem}</p>
          {q.options ? (
            <div className="mt-3 space-y-2">
              {q.options.map((o, k) => (
                <button
                  key={k}
                  disabled={result !== null}
                  className={cx(
                    'block w-full rounded-lg border px-3 py-2 text-left',
                    result === null && 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800',
                    result !== null && k === q.correctIndex && 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30',
                    result !== null && k === picked && k !== q.correctIndex && 'border-rose-500 bg-rose-50 dark:bg-rose-900/30',
                    result !== null && k !== picked && k !== q.correctIndex && 'border-slate-200 opacity-60 dark:border-slate-700',
                  )}
                  onClick={() => {
                    setPicked(k);
                    settle(k === q.correctIndex);
                  }}
                >
                  {o}
                </button>
              ))}
            </div>
          ) : (
            <>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (result === null && typed.trim()) settle(answerMatches(typed, q.answer));
              }}
            >
              <input className="input flex-1" autoFocus placeholder="Type the missing words" value={typed} disabled={result !== null} onChange={(e) => setTyped(e.target.value)} />
              {result === null && (
                <>
                  <button className="btn-primary" disabled={!typed.trim()}>
                    Check
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => settle(false)}>
                    Don’t know
                  </button>
                </>
              )}
            </form>
            {result === null && (
              <MicButton
                className="mt-2"
                label="Say it"
                onText={(t) => {
                  setTyped(t);
                  settle(answerMatches(t, q.answer));
                }}
              />
            )}
            </>
          )}
        </>
      ) : (
        <>
          <p className="mt-2 text-base">{STAGES[item.stage].prompt}</p>
          <p className="muted mt-1 text-sm">Say or write your answer, then reveal the book’s sentence and mark yourself.</p>
          {!revealed && (
            <button className="btn-primary mt-3" onClick={() => setRevealed(true)}>
              Reveal
            </button>
          )}
          {revealed && result === null && (
            <>
              <Quote item={item} book={book} />
              <div className="mt-3 flex gap-2">
                <button className="btn-primary" onClick={() => settle(true)}>
                  I knew it
                </button>
                <button className="btn-secondary" onClick={() => settle(false)}>
                  Not yet
                </button>
              </div>
            </>
          )}
        </>
      )}

      {result !== null && (
        <div className="mt-4">
          <div className={cx('font-semibold', result ? 'text-emerald-600' : 'text-rose-600')}>
            {result ? '✓ Correct' : q ? `✗ The answer is: ${q.answer}` : 'It will come back shortly.'}
          </div>
          {q && <Quote item={item} book={book} />}
          {!result && q && !q.options && typed.trim() && (
            <button className="btn-ghost mt-1 text-xs" onClick={() => setResult(true)}>
              I was right (count it)
            </button>
          )}
          {!result && <p className="muted mt-1 text-xs">You’ll see this one again in a few steps.</p>}
          <button className="btn-primary mt-3" autoFocus onClick={onNext}>
            Next →
          </button>
        </div>
      )}
    </Card>
  );
}

function Finish({
  lesson,
  topicName,
  progress,
  onSave,
  onExit,
  onRedo,
}: {
  lesson: Lesson;
  topicName: string;
  progress: FoundationProgress;
  onSave: (p: FoundationProgress) => void;
  onExit: () => void;
  onRedo: () => void;
}) {
  useEffect(() => {
    if (!progress.mastered) onSave({ ...progress, mastered: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items = lesson.stages.flatMap((s) => s.items).filter((it) => it.q);

  const saveToBank = async () => {
    const existing = new Set((await db.questions.where('topicId').equals(lesson.topicId).toArray()).map((q) => q.source?.quote));
    const files = new Map((await db.pdfs.toArray()).map((f) => [f.id, f]));
    const keep: Question[] = items
      .filter((it) => !existing.has(it.sentence))
      .map((it) => {
        const a = it.q!;
        return {
          ...blankQuestion(lesson.topicId),
          type: a.options ? 'mcq' : 'short',
          stem: a.stem,
          options: a.options ?? [],
          correctIndex: a.correctIndex ?? 0,
          answer: a.options ? '' : a.answer,
          explanation: a.options ? `Answer: ${a.answer}` : '',
          tags: ['auto', 'foundations'],
          textbookId: files.get(it.fileId)?.textbookId,
          source: { fileId: it.fileId, page: it.page, quote: it.sentence },
        };
      });
    await db.questions.bulkAdd(keep);
    onSave({ ...progress, mastered: true, savedToBank: true });
    toast(keep.length ? `${keep.length} questions added to your bank for spaced review` : 'They’re already in your question bank');
  };

  return (
    <Card>
      <h3 className="text-xl font-semibold">🎉 {topicName}: foundations complete</h3>
      <p className="mt-2">You’ve gone from the definition through to management and outcome, and passed the mastery round.</p>
      <p className="muted mt-1 text-sm">To keep it, add these questions to your question bank — the Quiz tab will then bring each one back just before you’d forget it.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={progress.savedToBank || !items.length} onClick={saveToBank}>
          {progress.savedToBank ? '✓ Added to question bank' : `Add ${items.length} questions to my bank`}
        </button>
        <button className="btn-secondary" onClick={onRedo}>
          Mastery round again
        </button>
        <button className="btn-ghost" onClick={onExit}>
          Choose another topic
        </button>
      </div>
    </Card>
  );
}
