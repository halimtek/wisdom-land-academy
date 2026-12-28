import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Check, CircleDashed, X } from 'lucide-react';
import { AttemptRunner } from '@/components/learn/attempt-runner';
import { StartButton } from '@/components/learn/start-button';
import { ReaderChip } from '@/components/reading/whos-reading';
import { fmt } from '@/i18n/locales.mjs';
import type { Messages } from '@/i18n/messages/en';
import { getI18n } from '@/i18n/page';
import { availability, percent, publicQuestions, studentReview, type Marks, type ReviewItem } from '@/lib/assessment-grading.mjs';
import { answersOf, deadlinePassed, questionsOf, submitAttempt } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { getReader } from '@/lib/reader-auth';
import '../../../../library/library-v2.css';
import '../../../learn.css';

const loadAttempt = (id: string) => prisma.assessmentAttempt.findUnique({
  where: { id },
  select: {
    id: true, userId: true, number: true, status: true, answers: true, marks: true, score: true, maxScore: true, needsMarking: true, deadlineAt: true,
    assessment: { select: { id: true, kind: true, title: true, instructions: true, questions: true, closesAt: true, opensAt: true } },
  },
});

export default async function AttemptPage({ params }: PageProps<'/[lang]/learn/[id]/attempt/[attemptId]'>) {
  const { id, attemptId } = await params;
  const { m, path } = await getI18n();
  const t = m.learn;
  const reader = await getReader();
  const back = <Link href={path(`/learn/${id}`)} className="wla-back-link"><ArrowLeft size={20} aria-hidden="true" className="flip-rtl" /> {t.backToOverview}</Link>;
  if (!reader) return <main className="wla-lib lr-page">{back}<section className="wr-me-empty"><p>{t.signInFirst}</p><ReaderChip /></section></main>;

  let attempt = await loadAttempt(attemptId);
  // Only the student who started it can open an attempt.
  if (!attempt || attempt.userId !== reader.id || attempt.assessment.id !== id) notFound();
  if (attempt.status === 'IN_PROGRESS' && deadlinePassed(attempt.deadlineAt)) {
    await submitAttempt(attempt.id);
    attempt = (await loadAttempt(attemptId))!;
  }
  const a = attempt.assessment;
  const questions = questionsOf(a.questions);
  const test = a.kind === 'TEST';

  if (attempt.status === 'IN_PROGRESS') {
    return (
      <main className="wla-lib lr-page lr-taking">
        <AttemptRunner
          attemptId={attempt.id}
          assessmentId={a.id}
          kind={a.kind}
          title={a.title}
          instructions={a.instructions}
          questions={publicQuestions(questions)}
          savedAnswers={answersOf(attempt.answers)}
          deadlineAt={attempt.deadlineAt?.toISOString() ?? null}
        />
      </main>
    );
  }

  // Worksheets show the answers right away; tests only once they have closed.
  const showAnswers = !test || (Boolean(a.closesAt) && availability(a) === 'closed');
  const review = studentReview(questions, answersOf(attempt.answers), attempt.marks as Marks | null, { showAnswers });
  const pct = percent(attempt.score, attempt.maxScore);

  return (
    <main className="wla-lib lr-page">
      <div className="wr-me-top">{back}<ReaderChip /></div>
      <section className={`lr-result${attempt.needsMarking ? ' is-waiting' : pct >= 80 ? ' is-great' : ''}`}>
        <p className="wla-eyebrow" dir="auto">{a.title}</p>
        <h1>{attempt.needsMarking ? t.handedIn : pct >= 80 ? t.greatWork : t.wellDone}</h1>
        <p className="lr-score"><strong>{fmt(t.scoreLine, { score: attempt.score ?? 0, max: attempt.maxScore, n: pct })}</strong></p>
        {attempt.needsMarking && <p>{t.waitingMarkingText}</p>}
        {!showAnswers && <p className="lr-note">{a.closesAt ? t.answersAfterClose : t.answersHidden}</p>}
        <div className="lr-result-actions">
          {!test && <StartButton assessmentId={a.id} label={t.tryAgain} />}
          <Link className="wla-button wla-button-light" href={path('/learn')}>{t.backToList}</Link>
        </div>
      </section>
      <section className="wr-me-card" aria-labelledby="review-title">
        <h2 id="review-title">{t.review}</h2>
        <ol className="lr-review">{review.map((item, index) => <ReviewRow key={item.id} item={item} index={index} t={t} />)}</ol>
      </section>
    </main>
  );
}

function ReviewRow({ item, index, t }: { item: ReviewItem; index: number; t: Messages['learn'] }) {
  const { mark } = item;
  const state = mark.pending ? 'pending' : mark.correct ? 'right' : mark.points > 0 ? 'partial' : 'wrong';
  const show = (value: unknown) => {
    if (value === null || value === undefined || value === '') return <em>{t.noAnswer}</em>;
    if (item.type === 'MULTIPLE_CHOICE') return <span dir="auto">{item.options?.[value as number]}</span>;
    if (item.type === 'TRUE_FALSE') return value ? t.true : t.false;
    return <span dir="auto" className="lr-pre">{String(value)}</span>;
  };
  return (
    <li className={`lr-review-item is-${state}`}>
      <div className="lr-review-head">
        <span className="lr-review-icon" aria-hidden="true">{state === 'right' ? <Check size={18} /> : state === 'pending' ? <CircleDashed size={18} /> : <X size={18} />}</span>
        <strong>{fmt(t.questionN, { n: index + 1 })}</strong>
        <span className="lr-review-points">{mark.pending ? t.waitingMarking : fmt(t.pointsOf, { n: mark.points, max: item.points })}</span>
      </div>
      <p className="lr-prompt lr-pre" dir="auto">{item.prompt}</p>
      <p className="lr-answer"><span>{t.yourAnswer}</span> {show(item.response)}</p>
      {item.correct !== undefined && state !== 'right' && (
        <p className="lr-answer is-correct"><span>{t.correctAnswer}</span> {Array.isArray(item.correct) ? <span dir="auto">{item.correct.join(' / ')}</span> : show(item.correct)}</p>
      )}
      {mark.feedback && <p className="lr-feedback" dir="auto"><span>{t.teacherFeedback}</span> {mark.feedback}</p>}
      {item.explanation && <p className="lr-explanation" dir="auto">{item.explanation}</p>}
      <span className="wla-sr">{state === 'right' ? t.right : state === 'pending' ? t.waitingMarking : t.wrong}</span>
    </li>
  );
}
