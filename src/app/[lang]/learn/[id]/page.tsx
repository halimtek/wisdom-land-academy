import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarClock, Clock, ListChecks, Star } from 'lucide-react';
import { ReaderChip } from '@/components/reading/whos-reading';
import { StartButton } from '@/components/learn/start-button';
import { formatDateTime } from '@/i18n/format';
import { fmt, plural } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { availability, percent } from '@/lib/assessment-grading.mjs';
import { questionsOf, submitExpiredAttempts } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { getReader } from '@/lib/reader-auth';
import '../../library/library-v2.css';
import '../learn.css';

export default async function AssessmentOverviewPage({ params }: PageProps<'/[lang]/learn/[id]'>) {
  const { id } = await params;
  const { m, path, intl } = await getI18n();
  const t = m.learn;
  const reader = await getReader();
  const back = <Link href={path('/learn')} className="wla-back-link"><ArrowLeft size={20} aria-hidden="true" className="flip-rtl" /> {t.backToList}</Link>;
  if (!reader) {
    return <main className="wla-lib lr-page">{back}<section className="wr-me-empty"><p>{t.signInFirst}</p><ReaderChip /></section></main>;
  }
  await submitExpiredAttempts(reader.id);
  const a = await prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true, kind: true, title: true, instructions: true, gradeId: true, isPublished: true, questions: true, totalPoints: true,
      timeLimitMinutes: true, opensAt: true, closesAt: true, subject: { select: { name: true } },
      attempts: { where: { userId: reader.id }, orderBy: { number: 'desc' }, select: { id: true, number: true, status: true, score: true, maxScore: true, needsMarking: true, submittedAt: true } },
    },
  });
  if (!a || !a.isPublished || a.gradeId !== reader.gradeId) notFound();
  const test = a.kind === 'TEST';
  const state = test ? availability(a) : 'open';
  const current = a.attempts.find((x) => x.status === 'IN_PROGRESS');
  const done = a.attempts.filter((x) => x.status === 'SUBMITTED');

  let action = null;
  if (current) action = <StartButton assessmentId={a.id} label={t.continue} />;
  else if (!test) action = <StartButton assessmentId={a.id} label={done.length ? t.tryAgain : t.start} />;
  else if (!done.length && state === 'open') action = <StartButton assessmentId={a.id} label={t.startTest} />;

  return (
    <main className="wla-lib lr-page">
      <div className="wr-me-top">{back}<ReaderChip /></div>
      <article className="lr-overview">
        <span className={`lr-kind ${test ? 'is-test' : ''}`}>{test ? t.test : t.worksheet}</span>
        <h1 dir="auto">{a.title}</h1>
        {a.subject && <p className="wla-eyebrow" dir="auto">{a.subject.name}</p>}
        <ul className="lr-facts">
          <li><ListChecks size={18} aria-hidden="true" />{plural(questionsOf(a.questions).length, t.questionCount)} · {plural(a.totalPoints, t.pointCount)}</li>
          {test && a.timeLimitMinutes && <li><Clock size={18} aria-hidden="true" />{fmt(t.timeLimit, { n: a.timeLimitMinutes })}</li>}
          {test && a.opensAt && <li><CalendarClock size={18} aria-hidden="true" />{fmt(t.opensAt, { date: formatDateTime(a.opensAt, intl) })}</li>}
          {test && a.closesAt && <li><CalendarClock size={18} aria-hidden="true" />{fmt(t.closesAt, { date: formatDateTime(a.closesAt, intl) })}</li>}
        </ul>
        {a.instructions && <p className="lr-instructions" dir="auto">{a.instructions}</p>}
        <p className="lr-rule">{test ? t.testRule : t.worksheetRule}</p>
        {test && !done.length && state === 'upcoming' && <p className="lr-note">{fmt(t.opens, { date: formatDateTime(a.opensAt!, intl) })}</p>}
        {test && !done.length && state === 'closed' && <p className="lr-note">{t.closedMissed}</p>}
        {action}
      </article>

      {done.length > 0 && (
        <section className="wr-me-card" aria-labelledby="attempts-title">
          <h2 id="attempts-title">{test ? t.yourResult : t.yourTries}</h2>
          <ul className="lr-attempts">
            {done.map((x) => (
              <li key={x.id}>
                <Link href={path(`/learn/${a.id}/attempt/${x.id}`)}>
                  <span>{test ? t.test : fmt(t.tryN, { n: x.number })}{x.submittedAt && <small>{formatDateTime(x.submittedAt, intl)}</small>}</span>
                  <strong>{x.needsMarking ? t.waitingMarking : <><Star size={16} aria-hidden="true" />{fmt(t.scoreLine, { score: x.score ?? 0, max: x.maxScore, n: percent(x.score, x.maxScore) })}</>}</strong>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
