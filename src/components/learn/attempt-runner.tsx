'use client';

import { AlarmClock, Check, CloudOff, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/client';
import { fmt, plural } from '@/i18n/locales.mjs';
import type { AnswerValue, Answers, PublicQuestion } from '@/lib/assessment-grading.mjs';

type SaveState = 'saved' | 'dirty' | 'saving' | 'offline';
const SAVE_DELAY_MS = 1500;

/**
 * Answering screen. Answers are saved automatically (shortly after each change, and
 * when the page is hidden); a timed test hands itself in when the time is up. The
 * server marks the answers; this screen never has the answer key.
 */
export function AttemptRunner({ attemptId, assessmentId, kind, title, instructions, questions, savedAnswers, deadlineAt }: {
  attemptId: string; assessmentId: string; kind: 'WORKSHEET' | 'TEST'; title: string; instructions: string | null;
  questions: PublicQuestion[]; savedAnswers: Answers; deadlineAt: string | null;
}) {
  const { m, path } = useI18n();
  const t = m.learn;
  const router = useRouter();
  const [answers, setAnswers] = useState<Answers>(savedAnswers);
  const [save, setSave] = useState<SaveState>('saved');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(answers);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = useRef(false);

  const answered = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;

  const persist = useCallback(async (keepalive = false) => {
    if (finished.current) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSave('saving');
    try {
      const response = await fetch(`/api/learn/attempts/${attemptId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: latest.current }), keepalive });
      const data = await response.json().catch(() => ({})) as { submitted?: boolean };
      if (data.submitted) { finished.current = true; router.refresh(); return; } // time ran out on the server
      setSave(response.ok ? 'saved' : 'offline');
    } catch {
      setSave('offline'); // kept on screen; saved again on the next change or when handing in
    }
  }, [attemptId, router]);

  function update(id: string, value: AnswerValue | undefined) {
    setAnswers((previous) => {
      const next = { ...previous };
      if (value === undefined || value === '') delete next[id]; else next[id] = value;
      latest.current = next;
      return next;
    });
    setSave('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), SAVE_DELAY_MS);
  }

  const submit = useCallback(async () => {
    if (finished.current) return;
    setSubmitting(true); setError('');
    if (timer.current) clearTimeout(timer.current);
    try {
      const response = await fetch(`/api/learn/attempts/${attemptId}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: latest.current }) });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(data.error ?? t.submitFailed); setSubmitting(false); return; }
      finished.current = true;
      router.refresh(); // the page now shows the result
    } catch {
      setError(t.submitFailed);
      setSubmitting(false);
    }
  }, [attemptId, router, t.submitFailed]);

  // Save when the student switches app or closes the tab.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden' && !finished.current) void persist(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [persist]);

  return (
    <div className="lr-runner">
      <header className="lr-runner-head">
        <div>
          <p className="wla-eyebrow">{kind === 'TEST' ? t.test : t.worksheet}</p>
          <h1 dir="auto">{title}</h1>
        </div>
        {deadlineAt && <Countdown deadlineAt={deadlineAt} onExpire={() => void submit()} />}
      </header>
      {instructions && <p className="lr-instructions" dir="auto">{instructions}</p>}

      <ol className="lr-questions">
        {questions.map((q, index) => (
          <li key={q.id} className="lr-question">
            <div className="lr-question-head"><strong>{fmt(t.questionN, { n: index + 1 })}</strong><span>{plural(q.points, t.pointsValue)}</span></div>
            <p className="lr-prompt lr-pre" dir="auto" id={`prompt-${q.id}`}>{q.prompt}</p>
            <QuestionInput question={q} value={answers[q.id]} onChange={(value) => update(q.id, value)} disabled={submitting} />
          </li>
        ))}
      </ol>

      <footer className="lr-runner-foot">
        <p className="lr-progress" aria-live="polite">{fmt(t.answeredOf, { n: answered, total: questions.length })}</p>
        <p className={`lr-save is-${save}`} aria-live="polite">
          {save === 'offline' ? <><CloudOff size={15} aria-hidden="true" />{t.notSaved}</> : save === 'saved' ? <><Check size={15} aria-hidden="true" />{t.saved}</> : t.saving}
        </p>
        {confirming ? (
          <div className="lr-confirm" role="group" aria-label={t.handIn}>
            <p>{answered < questions.length ? plural(questions.length - answered, t.unansweredWarning) : t.handInSure}</p>
            <button type="button" className="wla-button wla-button-light" onClick={() => setConfirming(false)} disabled={submitting}>{m.common.cancel}</button>
            <button type="button" className="wla-button wla-button-gold" onClick={() => void submit()} disabled={submitting}><Send size={18} aria-hidden="true" />{submitting ? m.common.pleaseWait : t.handIn}</button>
          </div>
        ) : (
          <button type="button" className="wla-button wla-button-gold wla-button-large" onClick={() => setConfirming(true)} disabled={submitting}><Send size={18} aria-hidden="true" />{t.handIn}</button>
        )}
        {error && <p className="wr-error" role="alert">{error}</p>}
        <a className="lr-later" href={path(`/learn/${assessmentId}`)} onClick={() => void persist(true)}>{t.finishLater}</a>
      </footer>
    </div>
  );
}

function QuestionInput({ question, value, onChange, disabled }: { question: PublicQuestion; value: AnswerValue | undefined; onChange: (value: AnswerValue | undefined) => void; disabled: boolean }) {
  const { m } = useI18n();
  const t = m.learn;
  const labelledBy = `prompt-${question.id}`;
  if (question.type === 'MULTIPLE_CHOICE' || question.type === 'TRUE_FALSE') {
    const choices: [AnswerValue, string][] = question.type === 'TRUE_FALSE'
      ? [[true, t.true], [false, t.false]]
      : (question.options ?? []).map((option, index) => [index, option]);
    return (
      <div className="lr-choices" role="radiogroup" aria-labelledby={labelledBy}>
        {choices.map(([choice, label], index) => (
          <label key={String(choice)} className={`lr-choice${value === choice ? ' is-selected' : ''}`}>
            <input type="radio" name={question.id} checked={value === choice} disabled={disabled} onChange={() => onChange(choice)} />
            {question.type === 'MULTIPLE_CHOICE' && <span className="lr-choice-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>}
            <span dir="auto">{label}</span>
          </label>
        ))}
      </div>
    );
  }
  if (question.type === 'FILL_BLANK') {
    return <input className="lr-text" type="text" aria-labelledby={labelledBy} placeholder={t.typeAnswer} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} dir="auto"
      value={typeof value === 'string' ? value : ''} disabled={disabled} onChange={(event) => onChange(event.target.value)} />;
  }
  return <textarea className="lr-text lr-written" aria-labelledby={labelledBy} placeholder={t.writeAnswer} maxLength={5000} rows={5} dir="auto"
    value={typeof value === 'string' ? value : ''} disabled={disabled} onChange={(event) => onChange(event.target.value)} />;
}

/** Remaining time for a timed test; hands the test in at zero. */
function Countdown({ deadlineAt, onExpire }: { deadlineAt: string; onExpire: () => void }) {
  const { m } = useI18n();
  const end = new Date(deadlineAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  const expired = useRef(false);
  const callback = useRef(onExpire);
  useEffect(() => { callback.current = onExpire; });
  useEffect(() => {
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= end && !expired.current) { expired.current = true; callback.current(); }
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [end]);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className={`lr-timer${left <= 60 ? ' is-urgent' : ''}`} role="timer" aria-live={left <= 60 ? 'polite' : 'off'} aria-label={fmt(m.learn.timeLeft, { time: text })}>
      <AlarmClock size={20} aria-hidden="true" /><span dir="ltr" suppressHydrationWarning>{text}</span>
    </div>
  );
}
