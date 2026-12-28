import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { formatDateTime } from '@/i18n/format';
import { fmt } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { percent, type Marks } from '@/lib/assessment-grading.mjs';
import { answersOf, canManageGrade, getStaff, questionsOf } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import MarkingForm from './marking-form';
import '../../../assessments.css';

export default async function AttemptMarkingPage({ params }: PageProps<'/[lang]/admin/assessments/[id]/results/[attemptId]'>) {
  const { id, attemptId } = await params;
  const { m, path, intl } = await getI18n();
  const staff = await getStaff();
  if (!staff) redirect(path('/'));
  const t = m.admin.assess;
  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true, number: true, status: true, answers: true, marks: true, score: true, maxScore: true, needsMarking: true, submittedAt: true,
      user: { select: { fullName: true, username: true } },
      assessment: { select: { id: true, kind: true, title: true, gradeId: true, questions: true } },
    },
  });
  if (!attempt || attempt.assessment.id !== id || !canManageGrade(staff, attempt.assessment.gradeId) || attempt.status !== 'SUBMITTED') notFound();
  const a = attempt.assessment;

  return (
    <div className="al-page">
      <Link href={path(`/admin/assessments/${a.id}/results`)} className="as-back"><ArrowLeft size={16} aria-hidden="true" className="flip-rtl" />{t.results}</Link>
      <header className="al-heading">
        <div>
          <span className="welcome-label" dir="auto">{a.title}{a.kind === 'WORKSHEET' ? ` · ${fmt(m.learn.tryN, { n: attempt.number })}` : ''}</span>
          <h1 dir="auto">{attempt.user.fullName}</h1>
          <p>{attempt.submittedAt && fmt(t.submittedOn, { date: formatDateTime(attempt.submittedAt, intl) })} · {fmt(t.scoreLine, { score: attempt.score ?? 0, max: attempt.maxScore, n: percent(attempt.score, attempt.maxScore) })}</p>
        </div>
      </header>
      <MarkingForm attemptId={attempt.id} questions={questionsOf(a.questions)} answers={answersOf(attempt.answers)} marks={(attempt.marks as Marks | null) ?? {}} />
    </div>
  );
}
