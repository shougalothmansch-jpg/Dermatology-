import { type ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { PageHeader, Tabs } from '../components/ui';
import { useDueCounts } from '../lib/queue';
import Essays from './study/Essays';
import Foundations from './study/Foundations';
import Progress from './study/Progress';
import QuestionBank from './study/QuestionBank';
import Quiz, { type QuizMode } from './study/Quiz';
import TextbookManager from './study/TextbookManager';
import TopicMap from './study/TopicMap';
import Dictionary from './Dictionary';
import { useStudyData, type StudyData } from './study/useStudyData';

type Part = { id: string; label: string; badge?: number; render: (d: StudyData, p: URLSearchParams) => ReactNode };

function Section({ eyebrow, title, subtitle, parts }: { eyebrow: string; title: string; subtitle: string; parts: Part[] }) {
  const [params, setParams] = useSearchParams();
  const data = useStudyData();
  const cur = parts.find((p) => p.id === params.get('tab')) ?? parts[0];
  return (
    <div>
      <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} />
      {parts.length > 1 && <Tabs value={cur.id} onChange={(t) => setParams({ tab: t }, { replace: true })} tabs={parts.map(({ id, label, badge }) => ({ id, label, badge }))} />}
      {data.loaded && cur.render(data, params)}
    </div>
  );
}

export function LearnPage() {
  const due = useDueCounts()?.total;
  return (
    <Section
      eyebrow="Questions & review"
      title="Learn"
      subtitle="Spaced review of your Anki deck and book questions, with a quote from your textbooks after every answer."
      parts={[
        { id: 'review', label: 'Review', badge: due || undefined, render: (d, p) => { const mode = (p.get('mode') as QuizMode | null) ?? 'due'; return <Quiz key={mode} data={d} initialMode={mode} />; } },
        { id: 'foundations', label: 'Foundations', render: (d) => <Foundations data={d} /> },
        { id: 'bank', label: 'Question bank', render: (d) => <QuestionBank data={d} /> },
        { id: 'progress', label: 'Progress', render: (d) => <Progress data={d} /> },
      ]}
    />
  );
}

export function LibraryPage() {
  return (
    <Section
      eyebrow="Books, syllabus & terms"
      title="Library"
      subtitle="Your textbook PDFs, the topics they cover, and the words you’ve collected."
      parts={[
        { id: 'books', label: 'Textbooks', render: (d) => <TextbookManager data={d} /> },
        { id: 'topics', label: 'Syllabus', render: (d) => <TopicMap data={d} /> },
        { id: 'terms', label: 'Dictionary', render: () => <Dictionary embedded /> },
      ]}
    />
  );
}

export function WritePage() {
  return (
    <Section
      eyebrow="Essays"
      title="Write"
      subtitle="Practise long answers by topic — type or dictate, then compare with your sources."
      parts={[{ id: 'essays', label: 'Essays', render: (d) => <Essays data={d} /> }]}
    />
  );
}

/** Old addresses (#/study?tab=…, #/terms) keep working. */
export function StudyRedirect() {
  const [p] = useSearchParams();
  const { pathname } = useLocation();
  if (pathname.startsWith('/terms')) return <Navigate to="/library?tab=terms" replace />;
  const tab = p.get('tab') ?? 'topics';
  const map: Record<string, [string, string?]> = {
    quiz: ['/learn', 'review'],
    foundations: ['/learn', 'foundations'],
    questions: ['/learn', 'bank'],
    progress: ['/learn', 'progress'],
    essays: ['/write'],
    textbooks: ['/library', 'books'],
    topics: ['/library', 'topics'],
  };
  const [path, newTab] = map[tab] ?? ['/learn'];
  // keep everything else (topic, mode, …)
  const rest = new URLSearchParams(p);
  rest.delete('tab');
  if (newTab) rest.set('tab', newTab);
  const to = `${path}${rest.toString() ? `?${rest}` : ''}`;
  return <Navigate to={to} replace />;
}
