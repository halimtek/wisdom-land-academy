import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ClipboardCheck, ClipboardList, Clock, Lock } from 'lucide-react';
import { ReaderChip } from '@/components/reading/whos-reading';
import { formatDateTime } from '@/i18n/format';
import { fmt, isLocale, plural } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { getMessages } from '@/i18n/server';
import { availability, percent } from '@/lib/assessment-grading.mjs';
import { questionsOf, submitExpiredAttempts } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { getReader } from '@/lib/reader-auth';
import '../library/library-v2.css';
import './learn.css';

export async function generateMetadata({ params }: PageProps<'/[lang]/learn'>): Promise<Metadata> {
  const { lang } = await params;
  const m = await getMessages(isLocale(lang) ? lang : 'en');
  return { title: `${m.learn.title} · ${m.common.schoolName}` };
}

// The signed-in student's worksheets and tests (per request, never cached).
export default async function LearnPage() {
  const { m, path, intl } = await getI18n();
  const t = m.learn;
  const reader = await getReader();
  const back = <Link href={path('/library')} className="wla-back-link"><ArrowLeft size={20} aria-hidden="true" className="flip-rtl" /> {m.library.back}</Link>;

  if (!reader || !reader.gradeId) {
    return (
      <main className="wla-lib lr-page">
        {back}
        <section className="wr-me-empty">
          <ClipboardList size={40} aria-hidden="true" />
          <h1>{t.title}</h1>
          <p>{reader ? t.noGrade : t.signInFirst}</p>
          {!reader && <ReaderChip />}
        </section>
      </main>
    );
  }

  await submitExpiredAttempts(reader.id);
  const items = await prisma.assessment.findMany({
    where: { gradeId: reader.gradeId, isPublished: true },
    orderBy: [{ kind: 'desc' }, { updatedAt: 'desc' }],
    select: {
      id: true, kind: true, title: true, questions: true, totalPoints: true, timeLimitMinutes: true, opensAt: true, closesAt: true,
      subject: { select: { name: true } },
      attempts: { where: { userId: reader.id }, orderBy: { number: 'desc' }, select: { status: true, score: true, maxScore: true, needsMarking: true } },
    },
  });
  const tests = items.filter((a) => a.kind === 'TEST');
  const worksheets = items.filter((a) => a.kind === 'WORKSHEET');

  const Card = ({ a }: { a: (typeof items)[number] }) => {
    const test = a.kind === 'TEST';
    const state = test ? availability(a) : 'open';
    const current = a.attempts.find((x) => x.status === 'IN_PROGRESS');
    const done = a.attempts.filter((x) => x.status === 'SUBMITTED');
    const best = done.reduce<number | null>((max, x) => Math.max(max ?? 0, percent(x.score, x.maxScore)), null);
    let status: string;
    let tone = '';
    if (current) { status = t.inProgress; tone = 'is-progress'; }
    else if (test && done[0]?.needsMarking) { status = t.waitingMarking; tone = 'is-waiting'; }
    else if (test && done[0]) { status = fmt(t.scored, { n: percent(done[0].score, done[0].maxScore) }); tone = 'is-done'; }
    else if (!test && best !== null) { status = fmt(t.bestScore, { n: best }); tone = 'is-done'; }
    else if (state === 'upcoming') { status = fmt(t.opens, { date: formatDateTime(a.opensAt!, intl) }); tone = 'is-locked'; }
    else if (state === 'closed') { status = t.closed; tone = 'is-locked'; }
    else status = t.notStarted;
    return (
      <li>
        <Link href={path(`/learn/${a.id}`)} className="lr-card">
          <span className={`lr-kind ${test ? 'is-test' : ''}`}>{test ? <ClipboardCheck size={18} aria-hidden="true" /> : <ClipboardList size={18} aria-hidden="true" />}{test ? t.test : t.worksheet}</span>
          <strong dir="auto">{a.title}</strong>
          <small>
            {a.subject && <span dir="auto">{a.subject.name} · </span>}
            {plural(questionsOf(a.questions).length, t.questionCount)}
            {test && a.timeLimitMinutes ? <> · <Clock size={13} aria-hidden="true" /> {fmt(t.minutes, { n: a.timeLimitMinutes })}</> : null}
          </small>
          {test && a.closesAt && state !== 'closed' && <small className="lr-due">{fmt(t.due, { date: formatDateTime(a.closesAt, intl) })}</small>}
          <span className={`lr-status ${tone}`}>{tone === 'is-locked' && <Lock size={13} aria-hidden="true" />}{status}</span>
        </Link>
      </li>
    );
  };

  return (
    <main className="wla-lib lr-page">
      <div className="wr-me-top">{back}<ReaderChip /></div>
      <header className="lr-head">
        <p className="wla-eyebrow">{reader.gradeName ?? m.common.schoolName}</p>
        <h1>{t.title}</h1>
        <p>{fmt(t.intro, { name: reader.firstName })}</p>
      </header>
      {items.length === 0 && <section className="wr-me-empty"><ClipboardList size={40} aria-hidden="true" /><p>{t.empty}</p></section>}
      {tests.length > 0 && <section className="lr-section"><h2>{t.tests}</h2><ul className="lr-list">{tests.map((a) => <Card key={a.id} a={a} />)}</ul></section>}
      {worksheets.length > 0 && <section className="lr-section"><h2>{t.worksheets}</h2><ul className="lr-list">{worksheets.map((a) => <Card key={a.id} a={a} />)}</ul></section>}
    </main>
  );
}
