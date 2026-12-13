import { useMemo, useState } from 'react';
import { db } from '../../db/db';
import { TOPIC_STATUSES, type Section, type Topic } from '../../db/types';
import { Modal } from '../../components/ui';
import { toast } from '../../components/Toast';
import { bestSection, bestTopic } from '../../lib/classify';
import { nowIso } from '../../lib/utils';
import type { StudyData } from './useStudyData';

type Action = string; // 'keep' | 's:<sectionId>' | 't:<topicId>'

/**
 * Sorts the topics of one section (e.g. "Bolognia chapters" made from a PDF, or an
 * Anki deck section) into the syllabus: each topic is merged into the matching
 * syllabus topic (its pages, questions, essays and notes move with it), or moved
 * into the section it belongs to.
 */
export default function SortSection({ data, section, onClose }: { data: StudyData; section: Section; onClose: () => void }) {
  const mine = useMemo(() => data.topics.filter((t) => t.sectionId === section.id).sort((a, b) => a.order - b.order), [data.topics, section.id]);
  const others = useMemo(() => data.topics.filter((t) => t.sectionId !== section.id), [data.topics, section.id]);
  const otherSections = useMemo(() => data.sections.filter((s) => s.id !== section.id), [data.sections, section.id]);
  const [plan, setPlan] = useState<Record<string, Action>>(() => {
    const p: Record<string, Action> = {};
    for (const t of mine) {
      const m = bestTopic(t.name, others);
      const s = m ? undefined : bestSection(t.name, otherSections);
      p[t.id] = m ? `t:${m.topic.id}` : s ? `s:${s.id}` : 'keep';
    }
    return p;
  });
  const [busy, setBusy] = useState(false);
  const counts = Object.values(plan).reduce((c, a) => ({ ...c, [a[0]]: (c[a[0]] ?? 0) + 1 }), {} as Record<string, number>);

  const apply = async () => {
    setBusy(true);
    try {
      await db.transaction('rw', [db.topics, db.questions, db.attempts, db.essays, db.essayPrompts, db.sections], async () => {
        const targets = new Map<string, Topic>();
        const nextOrder = new Map<string, number>();
        for (const s of otherSections) nextOrder.set(s.id, data.topics.filter((t) => t.sectionId === s.id).length);
        for (const src of mine) {
          const a = plan[src.id];
          if (a.startsWith('t:')) {
            const id = a.slice(2);
            const t = targets.get(id) ?? (await db.topics.get(id));
            if (!t) continue;
            const pages = [...(t.pages ?? [])];
            for (const p of src.pages ?? []) if (!pages.some((x) => x.fileId === p.fileId && x.from === p.from && x.to === p.to)) pages.push(p);
            const chapters = { ...t.chapters };
            for (const [book, ch] of Object.entries(src.chapters)) if (ch && !chapters[book]) chapters[book] = ch;
            const notes = src.notes.trim() ? `${t.notes}${t.notes.trim() ? '\n\n' : ''}From “${src.name}”:\n${src.notes.trim()}` : t.notes;
            const status = TOPIC_STATUSES[Math.max(TOPIC_STATUSES.indexOf(t.status), TOPIC_STATUSES.indexOf(src.status))];
            targets.set(id, { ...t, pages, chapters, notes, status, confidence: t.confidence || src.confidence, updatedAt: nowIso() });
            // everything attached to the chapter topic moves to the syllabus topic
            await db.questions.where('topicId').equals(src.id).modify({ topicId: id });
            await db.attempts.where('topicId').equals(src.id).modify({ topicId: id });
            await db.essays.where('topicId').equals(src.id).modify({ topicId: id });
            await db.essayPrompts.where('topicId').equals(src.id).modify({ topicId: id });
            await db.topics.delete(src.id);
          } else if (a.startsWith('s:')) {
            const sid = a.slice(2);
            const order = nextOrder.get(sid) ?? 0;
            nextOrder.set(sid, order + 1);
            await db.topics.update(src.id, { sectionId: sid, order, updatedAt: nowIso() });
          }
        }
        await db.topics.bulkPut([...targets.values()]);
        if (!(await db.topics.where('sectionId').equals(section.id).count())) await db.sections.delete(section.id);
      });
      toast(`Sorted: ${counts.t ?? 0} merged into topics, ${counts.s ?? 0} moved to sections`);
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not sort');
    } finally {
      setBusy(false);
    }
  };

  const sectionName = (id: string) => data.sectionById.get(id)?.name ?? '';
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Sort “${section.name}” into the syllabus`}
      footer={
        <>
          <span className="muted mr-auto self-center text-xs">
            {counts.t ?? 0} merge · {counts.s ?? 0} move · {counts.k ?? 0} keep
          </span>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !mine.length} onClick={apply}>{busy ? 'Sorting…' : 'Apply'}</button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="muted">
          Each chapter is <b>merged</b> into the matching syllabus topic — its PDF pages, chapter number, questions, essays and notes move there — or <b>moved</b> into the section it belongs to when there's no single matching topic. Check the list and change anything before applying.
        </p>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {mine.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 basis-full font-medium sm:basis-0">{t.name}</span>
              <select className="input w-full sm:w-80" value={plan[t.id]} onChange={(e) => setPlan((p) => ({ ...p, [t.id]: e.target.value }))} aria-label={`Where should ${t.name} go`}>
                <option value="keep">Keep in “{section.name}”</option>
                <optgroup label="Move to section">
                  {otherSections.map((s) => <option key={s.id} value={`s:${s.id}`}>→ {s.name}</option>)}
                </optgroup>
                {otherSections.map((s) => {
                  const ts = others.filter((o) => o.sectionId === s.id);
                  return ts.length ? (
                    <optgroup key={s.id} label={`Merge into topic — ${s.name}`}>
                      {ts.map((o) => <option key={o.id} value={`t:${o.id}`}>⇢ {o.name}</option>)}
                    </optgroup>
                  ) : null;
                })}
              </select>
              <span className="muted basis-full text-xs sm:hidden">
                {plan[t.id].startsWith('t:') ? `Merge into ${data.topicById.get(plan[t.id].slice(2))?.name} (${sectionName(data.topicById.get(plan[t.id].slice(2))?.sectionId ?? '')})` : plan[t.id].startsWith('s:') ? `Move to ${sectionName(plan[t.id].slice(2))}` : 'Stays here'}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
