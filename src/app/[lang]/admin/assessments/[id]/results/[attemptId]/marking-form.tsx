'use client';

import { Check, CircleDashed, Save, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/locales.mjs';
import type { Answers, Marks, Question } from '@/lib/assessment-grading.mjs';

/** Shows a student's answers; the teacher gives points and feedback for written answers. */
export default function MarkingForm({ attemptId, questions, answers, marks }: { attemptId: string; questions: Question[]; answers: Answers; marks: Marks }) {
  const { m } = useI18n();
  const t = m.admin.assess;
  const router = useRouter();
  const written = questions.filter((q) => q.type === 'WRITTEN');
  const [given, setGiven] = useState<Record<string, { points: string; feedback: string }>>(() => Object.fromEntries(written.map((q) => [q.id, {
    points: marks[q.id]?.pending ? '' : String(marks[q.id]?.points ?? 0), feedback: marks[q.id]?.feedback ?? '',
  }])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  async function save() {
    setSaving(true); setMessage(null);
    const payload = Object.fromEntries(Object.entries(given).filter(([, v]) => v.points !== '').map(([qid, v]) => [qid, { points: Number(v.points), feedback: v.feedback || undefined }]));
    try {
      const response = await fetch(`/api/admin/assessments/attempts/${attemptId}/marks`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ marks: payload }) });
      const data = await response.json().catch(() => ({})) as { error?: string; message?: string };
      setMessage({ error: !response.ok, text: (response.ok ? data.message : data.error) ?? m.admin.books.unreachable });
      if (response.ok) router.refresh();
    } catch {
      setMessage({ error: true, text: m.admin.books.unreachable });
    }
    setSaving(false);
  }

  const shown = (q: Question, value: unknown) => {
    if (value === undefined || value === null || value === '') return <em className="as-muted">{m.learn.noAnswer}</em>;
    if (q.type === 'MULTIPLE_CHOICE') return <span dir="auto">{q.options?.[value as number]}</span>;
    if (q.type === 'TRUE_FALSE') return value ? m.learn.true : m.learn.false;
    return <span dir="auto" className="as-pre">{String(value)}</span>;
  };
  const correctText = (q: Question) => q.type === 'MULTIPLE_CHOICE' ? q.options?.[q.correct ?? 0] : q.type === 'TRUE_FALSE' ? (q.answer ? m.learn.true : m.learn.false) : q.type === 'FILL_BLANK' ? q.accepted?.join(' / ') : null;

  return (
    <form className="as-marking" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <ol className="as-mark-list">
        {questions.map((q, index) => {
          const mark = marks[q.id] ?? { points: 0 };
          const state = mark.pending ? 'pending' : mark.correct ? 'right' : mark.points > 0 ? 'partial' : 'wrong';
          return (
            <li key={q.id} className={`as-mark-item is-${state}`}>
              <div className="as-mark-head">
                <span aria-hidden="true">{state === 'right' ? <Check size={16} /> : state === 'pending' ? <CircleDashed size={16} /> : <X size={16} />}</span>
                <strong>{fmt(m.learn.questionN, { n: index + 1 })}</strong>
                <span className="as-muted">{mark.pending ? t.needsMarking : fmt(m.learn.pointsOf, { n: mark.points, max: q.points })}</span>
              </div>
              <p className="as-pre" dir="auto"><strong>{q.prompt}</strong></p>
              <p><span className="as-label">{t.answerGiven}</span> {shown(q, answers[q.id])}</p>
              {correctText(q) && <p><span className="as-label">{m.learn.correctAnswer}</span> <span dir="auto">{correctText(q)}</span></p>}
              {q.type === 'WRITTEN' && (
                <div className="as-mark-inputs">
                  <label className="form-field">{fmt(t.pointsOutOf, { max: q.points })}
                    <input type="number" min={0} max={q.points} step={0.5} inputMode="decimal" value={given[q.id]?.points ?? ''} onChange={(e) => setGiven((g) => ({ ...g, [q.id]: { ...g[q.id], points: e.target.value } }))} />
                  </label>
                  <label className="form-field form-field-wide">{t.feedback} <span className="field-optional">{m.common.optional}</span>
                    <textarea rows={2} maxLength={1000} dir="auto" value={given[q.id]?.feedback ?? ''} onChange={(e) => setGiven((g) => ({ ...g, [q.id]: { ...g[q.id], feedback: e.target.value } }))} />
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {written.length > 0 && (
        <footer className="as-savebar">
          <p className={message?.error ? 'action-feedback error' : 'action-feedback'} role={message?.error ? 'alert' : 'status'} aria-live="polite">{message?.text}</p>
          <button type="submit" className="al-button al-button-primary" disabled={saving}><Save size={16} aria-hidden="true" />{saving ? m.common.saving : t.saveMarks}</button>
        </footer>
      )}
    </form>
  );
}
