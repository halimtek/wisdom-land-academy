'use client';

import { ArrowDown, ArrowUp, CheckCircle2, CircleDot, Copy, ListChecks, PenLine, Plus, Save, TextCursorInput, Trash2, ToggleLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';
import { fmt, plural } from '@/i18n/locales.mjs';
import type { Question, QuestionType } from '@/lib/assessment-grading.mjs';

type GradeOption = { id: string; name: string; subjects: { id: string; name: string }[] };
type Draft = { key: string; id?: string; type: QuestionType; prompt: string; points: number; options: string[]; correct: number; answer: boolean | null; accepted: string; explanation: string };
export type EditorInitial = {
  id?: string; kind: 'WORKSHEET' | 'TEST'; title: string; instructions: string; gradeId: string; subjectId: string;
  timeLimitMinutes: number | null; opensAt: string | null; closesAt: string | null; isPublished: boolean; questions: Question[];
};

// School times are Ethiopian time (UTC+3, no daylight saving): the date-time inputs
// show and accept Ethiopian time on every device.
const ADDIS_OFFSET = '+03:00';
function toInput(iso: string | null) {
  if (!iso) return '';
  const local = new Date(new Date(iso).getTime() + 3 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 16);
}
const fromInput = (value: string) => (value ? new Date(`${value}:00${ADDIS_OFFSET}`).toISOString() : null);

let counter = 0;
const nextKey = () => `q${++counter}`;
const toDraft = (q: Question): Draft => ({
  key: nextKey(), id: q.id, type: q.type, prompt: q.prompt, points: q.points,
  options: q.options ?? ['', ''], correct: q.correct ?? 0, answer: q.answer ?? null,
  accepted: (q.accepted ?? []).join('\n'), explanation: q.explanation ?? '',
});
const blank = (type: QuestionType): Draft => ({ key: nextKey(), type, prompt: '', points: type === 'WRITTEN' ? 5 : 1, options: ['', '', ''], correct: 0, answer: null, accepted: '', explanation: '' });

function toQuestion(d: Draft) {
  const base = { id: d.id, type: d.type, prompt: d.prompt, points: Number(d.points), explanation: d.explanation || undefined };
  if (d.type === 'MULTIPLE_CHOICE') return { ...base, options: d.options, correct: d.correct };
  if (d.type === 'TRUE_FALSE') return { ...base, answer: d.answer ?? undefined };
  if (d.type === 'FILL_BLANK') return { ...base, accepted: d.accepted.split('\n') };
  return base;
}

export default function AssessmentEditor({ initial, grades, locked }: { initial: EditorInitial; grades: GradeOption[]; locked: boolean }) {
  const { m, path } = useI18n();
  const t = m.admin.assess;
  const router = useRouter();
  const [kind, setKind] = useState(initial.kind);
  const [title, setTitle] = useState(initial.title);
  const [instructions, setInstructions] = useState(initial.instructions);
  const [gradeId, setGradeId] = useState(initial.gradeId || grades[0]?.id || '');
  const [subjectId, setSubjectId] = useState(initial.subjectId);
  const [timeLimit, setTimeLimit] = useState(initial.timeLimitMinutes ? String(initial.timeLimitMinutes) : '');
  const [opensAt, setOpensAt] = useState(toInput(initial.opensAt));
  const [closesAt, setClosesAt] = useState(toInput(initial.closesAt));
  const [isPublished, setIsPublished] = useState(initial.isPublished);
  const [questions, setQuestions] = useState<Draft[]>(() => (initial.questions.length ? initial.questions.map(toDraft) : [blank('MULTIPLE_CHOICE')]));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const test = kind === 'TEST';
  const subjects = grades.find((g) => g.id === gradeId)?.subjects ?? [];
  const total = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  const typeLabel: Record<QuestionType, string> = { MULTIPLE_CHOICE: t.typeChoice, TRUE_FALSE: t.typeTrueFalse, FILL_BLANK: t.typeFill, WRITTEN: t.typeWritten };

  const change = (key: string, patch: Partial<Draft>) => setQuestions((list) => list.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  const move = (index: number, by: number) => setQuestions((list) => {
    const next = [...list]; const target = index + by;
    if (target < 0 || target >= next.length) return list;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  async function save() {
    setSaving(true); setMessage(null);
    try {
      const body = {
        id: initial.id, kind, title, instructions, gradeId, subjectId: subjectId || null,
        timeLimitMinutes: test && timeLimit ? Number(timeLimit) : null,
        opensAt: test ? fromInput(opensAt) : null, closesAt: test ? fromInput(closesAt) : null,
        isPublished, questions: questions.map(toQuestion),
      };
      const response = await fetch('/api/admin/assessments', { method: initial.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({})) as { id?: string; error?: string; message?: string };
      if (!response.ok) { setMessage({ error: true, text: data.error ?? t.notSaved }); return; }
      setMessage({ error: false, text: data.message ?? t.saved });
      if (!initial.id && data.id) router.replace(path(`/admin/assessments/${data.id}/edit`));
      else router.refresh();
    } catch {
      setMessage({ error: true, text: m.admin.books.unreachable });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="as-editor" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <section className="as-card">
        <div className="as-kind-switch" role="radiogroup" aria-label={t.type}>
          {(['WORKSHEET', 'TEST'] as const).map((value) => (
            <label key={value} className={`as-kind-option${kind === value ? ' is-active' : ''}`}>
              <input type="radio" name="kind" checked={kind === value} disabled={locked} onChange={() => setKind(value)} />
              <strong>{value === 'TEST' ? t.test : t.worksheet}</strong>
              <small>{value === 'TEST' ? t.testHint : t.worksheetHint}</small>
            </label>
          ))}
        </div>
        <div className="as-grid">
          <label className="form-field form-field-wide">{t.titleLabel}<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={160} placeholder={t.titlePlaceholder} dir="auto" /></label>
          <label className="form-field">{t.gradeLabel}<select value={gradeId} disabled={locked} onChange={(e) => { setGradeId(e.target.value); setSubjectId(''); }} required>
            {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="form-field">{t.subjectLabel} <span className="field-optional">{m.common.optional}</span><select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">{t.noSubject}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="form-field form-field-wide">{t.instructionsLabel} <span className="field-optional">{m.common.optional}</span><textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} maxLength={3000} placeholder={t.instructionsPlaceholder} dir="auto" /></label>
          {test && <>
            <label className="form-field">{t.timeLimitLabel} <span className="field-optional">{t.timeLimitHint}</span><input type="number" inputMode="numeric" min={1} max={300} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} /></label>
            <label className="form-field">{t.opensLabel} <span className="field-optional">{t.ethiopiaTime}</span><input type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} /></label>
            <label className="form-field">{t.closesLabel} <span className="field-optional">{t.ethiopiaTime}</span><input type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} /></label>
          </>}
        </div>
      </section>

      {locked && <p className="as-warning">{t.lockedNotice}</p>}

      <section className="as-questions" aria-label={t.questions}>
        <div className="as-questions-head"><h2>{t.questions}</h2><span>{plural(total, t.totalPoints)}</span></div>
        {questions.map((q, index) => (
          <fieldset key={q.key} className="as-question" disabled={locked}>
            <legend>{fmt(t.questionN, { n: index + 1 })} · {typeLabel[q.type]}</legend>
            <div className="as-question-tools">
              <label className="as-points">{t.points}<input type="number" min={1} max={100} value={q.points} onChange={(e) => change(q.key, { points: Number(e.target.value) })} /></label>
              <button type="button" className="al-icon-button" aria-label={t.moveUp} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
              <button type="button" className="al-icon-button" aria-label={t.moveDown} disabled={index === questions.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
              <button type="button" className="al-icon-button" aria-label={t.duplicate} onClick={() => setQuestions((list) => [...list.slice(0, index + 1), { ...q, key: nextKey(), id: undefined, options: [...q.options] }, ...list.slice(index + 1)])}><Copy size={16} /></button>
              <button type="button" className="al-icon-button as-danger" aria-label={t.removeQuestion} disabled={questions.length === 1} onClick={() => setQuestions((list) => list.filter((item) => item.key !== q.key))}><Trash2 size={16} /></button>
            </div>
            <label className="form-field form-field-wide">{t.prompt}<textarea value={q.prompt} onChange={(e) => change(q.key, { prompt: e.target.value })} rows={2} maxLength={2000} required dir="auto" /></label>

            {q.type === 'MULTIPLE_CHOICE' && (
              <div className="as-options" role="radiogroup" aria-label={t.choices}>
                <p className="as-help">{t.choicesHelp}</p>
                {q.options.map((option, oi) => (
                  <div key={oi} className={`as-option${q.correct === oi ? ' is-correct' : ''}`}>
                    <input type="radio" name={`correct-${q.key}`} aria-label={fmt(t.markCorrect, { n: oi + 1 })} checked={q.correct === oi} onChange={() => change(q.key, { correct: oi })} />
                    <span className="as-option-letter" aria-hidden="true">{String.fromCharCode(65 + oi)}</span>
                    <input aria-label={fmt(t.choiceN, { n: oi + 1 })} value={option} maxLength={300} required dir="auto" onChange={(e) => change(q.key, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })} />
                    <button type="button" className="al-icon-button" aria-label={fmt(t.removeChoice, { n: oi + 1 })} disabled={q.options.length <= 2}
                      onClick={() => change(q.key, { options: q.options.filter((_, i) => i !== oi), correct: q.correct === oi ? 0 : q.correct > oi ? q.correct - 1 : q.correct })}><Trash2 size={14} /></button>
                  </div>
                ))}
                {q.options.length < 6 && <button type="button" className="al-button al-button-ghost" onClick={() => change(q.key, { options: [...q.options, ''] })}><Plus size={14} aria-hidden="true" />{t.addChoice}</button>}
              </div>
            )}
            {q.type === 'TRUE_FALSE' && (
              <div className="as-truefalse" role="radiogroup" aria-label={t.correctAnswer}>
                {[true, false].map((value) => (
                  <label key={String(value)} className={`as-tf${q.answer === value ? ' is-correct' : ''}`}><input type="radio" name={`tf-${q.key}`} checked={q.answer === value} onChange={() => change(q.key, { answer: value })} />{value ? m.learn.true : m.learn.false}</label>
                ))}
              </div>
            )}
            {q.type === 'FILL_BLANK' && (
              <label className="form-field form-field-wide">{t.accepted} <span className="field-optional">{t.acceptedHint}</span><textarea value={q.accepted} onChange={(e) => change(q.key, { accepted: e.target.value })} rows={3} required dir="auto" /></label>
            )}
            {q.type === 'WRITTEN' && <p className="as-help">{t.writtenHelp}</p>}
            <label className="form-field form-field-wide">{t.explanation} <span className="field-optional">{t.explanationHint}</span><textarea value={q.explanation} onChange={(e) => change(q.key, { explanation: e.target.value })} rows={2} maxLength={1000} dir="auto" /></label>
          </fieldset>
        ))}
        {!locked && (
          <div className="as-add" role="group" aria-label={t.addQuestion}>
            <span>{t.addQuestion}</span>
            <button type="button" className="al-button al-button-secondary" onClick={() => setQuestions((l) => [...l, blank('MULTIPLE_CHOICE')])}><CircleDot size={15} aria-hidden="true" />{t.typeChoice}</button>
            <button type="button" className="al-button al-button-secondary" onClick={() => setQuestions((l) => [...l, blank('TRUE_FALSE')])}><ToggleLeft size={15} aria-hidden="true" />{t.typeTrueFalse}</button>
            <button type="button" className="al-button al-button-secondary" onClick={() => setQuestions((l) => [...l, blank('FILL_BLANK')])}><TextCursorInput size={15} aria-hidden="true" />{t.typeFill}</button>
            <button type="button" className="al-button al-button-secondary" onClick={() => setQuestions((l) => [...l, blank('WRITTEN')])}><PenLine size={15} aria-hidden="true" />{t.typeWritten}</button>
          </div>
        )}
      </section>

      <footer className="as-savebar">
        <label className="consent-check"><input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} /><span>{t.publishLabel}</span></label>
        <p className={message?.error ? 'action-feedback error' : 'action-feedback'} role={message?.error ? 'alert' : 'status'} aria-live="polite">
          {message && !message.error && <CheckCircle2 size={15} aria-hidden="true" />}{message?.text}
        </p>
        <span className="as-summary"><ListChecks size={15} aria-hidden="true" />{plural(questions.length, t.questionCount)} · {plural(total, t.pointCount)}</span>
        <button type="submit" className="al-button al-button-primary" disabled={saving || grades.length === 0}><Save size={16} aria-hidden="true" />{saving ? m.common.saving : t.save}</button>
      </footer>
    </form>
  );
}
