import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import Icon from '../components/Icon';
import DailyQuote, { useDisplayName } from '../components/DailyQuote';
import { daysUntilDate, nextDeadline } from './Conferences';
import { ProgressBar } from '../components/ui';
import { completionPct } from '../lib/prospero';
import { stageName } from '../lib/research';
import { useDueCounts } from '../lib/queue';
import { formatDate, pct } from '../lib/utils';
import { useStudyData } from './study/useStudyData';

function Row({ to, eyebrow, title, meta }: { to: string; eyebrow: string; title: string; meta?: string }) {
  return (
    <Link to={to} className="group flex items-center gap-4 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="label mb-0.5">{eyebrow}</div>
        <div className="truncate font-display text-lg text-slate-900 dark:text-white">{title}</div>
        {meta && <div className="muted truncate text-sm">{meta}</div>}
      </div>
      <Icon name="chevron" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export default function Dashboard() {
  const data = useStudyData();
  const name = useDisplayName();
  const counts = useDueCounts();
  const totalQuestions = useLiveQuery(() => db.questions.count(), []);
  const lastEssay = useLiveQuery(() => db.essays.orderBy('createdAt').last(), []);
  const lastBook = useLiveQuery(async () => (await db.pdfs.toArray()).filter((f) => f.readAt).sort((a, b) => (b.readAt! > a.readAt! ? 1 : -1))[0] ?? null, []);
  const protocols = useLiveQuery(() => db.protocols.orderBy('updatedAt').reverse().toArray(), []);
  const termCount = useLiveQuery(() => db.terms.count(), []);
  const activeProject = useLiveQuery(() => db.researchProjects.orderBy('updatedAt').reverse().filter((p) => p.status === 'Active').first(), []);
  const conferences = useLiveQuery(() => db.conferences.toArray(), []);
  const week = useLiveQuery(() => db.attempts.where('date').aboveOrEqual(new Date(Date.now() - 7 * 86400000).toISOString()).toArray(), []);

  if (!data.loaded || !counts || totalQuestions === undefined || lastBook === undefined || !protocols || !week || termCount === undefined) return null;

  const due = counts.total;
  const mastered = data.topics.filter((t) => t.status === 'Mastered').length;
  const activeProtocol = protocols.find((p) => !['Completed and published', 'Discontinued'].includes(p.fields.status ?? ''));
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const weekAcc = pct(week.filter((a) => a.correct).length, week.length);

  return (
    <div className="space-y-8">
      <header className="mt-2">
        <div className="eyebrow mb-2">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <h1 className="h1">
          {greeting}, {name || 'Dr. Shoug'} <span className="text-brand-600 dark:text-brand-400" aria-hidden>♥</span>
        </h1>
      </header>

      <DailyQuote />

      {/* the one thing to do now */}
      <section className="relative overflow-hidden rounded-[1.75rem] bg-slate-900 p-7 text-slate-50 shadow-lift dark:bg-slate-900 dark:ring-1 dark:ring-slate-800 sm:p-9">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-brand-300/10 blur-3xl" />
        <div className="relative">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-200">Today’s review</div>
          {due > 0 ? (
            <>
              <p className="mt-3 font-display text-[2.6rem] leading-none sm:text-6xl">
                {due} <span className="text-slate-400">card{due === 1 ? '' : 's'}</span>
              </p>
              <p className="mt-3 text-sm text-slate-300">
                {counts.reviews} to review · {counts.fresh} new
                {week.length > 0 && ` · ${weekAcc}% correct this week`}
              </p>
              <Link to="/learn?tab=review&mode=due" className="btn mt-7 bg-slate-50 px-6 py-2.5 text-slate-900 hover:bg-white">
                Begin <Icon name="arrow" className="h-4 w-4" />
              </Link>
            </>
          ) : (
            <>
              <p className="mt-3 font-display text-3xl leading-tight sm:text-4xl">{totalQuestions ? 'All caught up.' : 'Let’s build your question bank.'}</p>
              <p className="mt-3 text-sm text-slate-300">
                {totalQuestions ? 'Nothing due right now — strengthen a weak area or learn a new topic.' : 'Import your Anki deck, or learn a topic from your textbooks.'}
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                <Link to={totalQuestions ? '/learn?tab=review&mode=weak' : '/learn?tab=bank'} className="btn bg-slate-50 px-6 py-2.5 text-slate-900 hover:bg-white">
                  {totalQuestions ? 'Weak areas' : 'Add questions'} <Icon name="arrow" className="h-4 w-4" />
                </Link>
                <Link to="/learn?tab=foundations" className="btn border border-slate-600 px-5 text-slate-100 hover:bg-slate-800">Foundations</Link>
              </div>
            </>
          )}
        </div>
      </section>

      {/* pick up where you left off */}
      <section className="card p-6">
        <h2 className="h2 mb-4">Continue</h2>
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
          {lastBook ? (
            <Row to={`/read/${lastBook.id}${lastBook.lastPage ? `?page=${lastBook.lastPage}` : ''}`} eyebrow="Reading" title={lastBook.name.replace(/\.pdf$/i, '')} meta={lastBook.lastPage ? `Page ${lastBook.lastPage} of ${lastBook.pageCount}` : undefined} />
          ) : (
            <Row to="/library?tab=books" eyebrow="Library" title="Open your textbooks" meta="Add or read your PDFs" />
          )}
          {lastEssay ? (
            <Row to="/write" eyebrow="Writing" title={data.topicById.get(lastEssay.topicId)?.name ?? 'Your last essay'} meta={`${formatDate(lastEssay.createdAt)} · ${lastEssay.wordCount} words`} />
          ) : (
            <Row to="/write" eyebrow="Writing" title="Write your first essay" meta="Type or dictate a long answer" />
          )}
          {conferences && (() => {
            const d = nextDeadline(conferences);
            if (!d) return null;
            const n = daysUntilDate(d.date);
            if (n > 45) return null;
            return <Row to="/conferences" eyebrow="Conference deadline" title={d.c.name} meta={`${d.label} ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}`} />;
          })()}
          {activeProject && <Row to={`/research/p/${activeProject.id}?stage=${activeProject.stage}`} eyebrow="Research project" title={activeProject.title} meta={activeProject.nextAction?.trim() || `Stage ${activeProject.stage} of 8 · ${stageName(activeProject.stage)}`} />}
          {activeProtocol && <Row to={`/research/${activeProtocol.id}`} eyebrow="Research" title={activeProtocol.name} meta={`${completionPct(activeProtocol.fields)}% of the protocol written`} />}
        </div>
      </section>

      {/* quiet overview */}
      <section className="grid grid-cols-3 gap-3">
        {[
          { to: '/library?tab=topics', v: `${pct(mastered, data.topics.length)}%`, l: 'Syllabus mastered' },
          { to: '/learn?tab=bank', v: totalQuestions.toLocaleString(), l: 'Questions' },
          { to: '/library?tab=terms', v: termCount.toLocaleString(), l: 'Terms' },
        ].map((s) => (
          <Link key={s.l} to={s.to} className="card p-4 transition-shadow hover:shadow-lift sm:p-5">
            <div className="font-display text-2xl text-slate-900 dark:text-white sm:text-3xl">{s.v}</div>
            <div className="muted mt-0.5 text-xs sm:text-sm">{s.l}</div>
          </Link>
        ))}
      </section>

      <section className="card p-6">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="h2">Syllabus</h2>
          <Link to="/library?tab=topics" className="text-sm text-brand-700 hover:underline dark:text-brand-300">View all</Link>
        </div>
        <ul className="space-y-4">
          {data.grouped.slice(0, 6).map(({ section, topics }) => {
            const m = topics.filter((t) => t.status === 'Mastered').length;
            return (
              <li key={section.id}>
                <div className="mb-1.5 flex justify-between gap-3 text-sm">
                  <span className="truncate">{section.name}</span>
                  <span className="muted shrink-0 tabular-nums">{m}/{topics.length}</span>
                </div>
                <ProgressBar value={pct(m, topics.length)} className="h-1.5" />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
