import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Pencil } from 'lucide-react';
import { formatDateTime } from '@/i18n/format';
import { fmt } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { percent } from '@/lib/assessment-grading.mjs';
import { canManageGrade, getStaff, submitExpiredForAssessment } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import '../../assessments.css';

export default async function AssessmentResultsPage({ params }: PageProps<'/[lang]/admin/assessments/[id]/results'>) {
  const { id } = await params;
  const { m, path, intl } = await getI18n();
  const staff = await getStaff();
  if (!staff) redirect(path('/'));
  const t = m.admin.assess;
  const a = await prisma.assessment.findUnique({ where: { id }, select: { id: true, kind: true, title: true, gradeId: true, totalPoints: true, grade: { select: { name: true } } } });
  if (!a || !canManageGrade(staff, a.gradeId)) notFound();

  // Hand in any timed attempts whose time ran out, so results are complete.
  await submitExpiredForAssessment(id);

  const [students, attempts] = await Promise.all([
    prisma.user.findMany({ where: { role: 'STUDENT', gradeId: a.gradeId }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, username: true } }),
    prisma.assessmentAttempt.findMany({ where: { assessmentId: id }, orderBy: { number: 'desc' }, select: { id: true, userId: true, number: true, status: true, score: true, maxScore: true, needsMarking: true, submittedAt: true } }),
  ]);
  const byStudent = new Map<string, typeof attempts>();
  for (const attempt of attempts) byStudent.set(attempt.userId, [...(byStudent.get(attempt.userId) ?? []), attempt]);
  const test = a.kind === 'TEST';

  const rows = students.map((student) => {
    const list = byStudent.get(student.id) ?? [];
    const submitted = list.filter((x) => x.status === 'SUBMITTED');
    // Tests: the one attempt. Worksheets: a try waiting for marking, otherwise the best try.
    const shown = test ? submitted[0] : submitted.find((x) => x.needsMarking) ?? submitted.reduce<(typeof submitted)[number] | undefined>((best, x) => (!best || percent(x.score, x.maxScore) > percent(best.score, best.maxScore) ? x : best), undefined);
    return { student, shown, tries: submitted.length, inProgress: list.some((x) => x.status === 'IN_PROGRESS') };
  });
  const done = rows.filter((r) => r.shown);
  const average = done.length ? Math.round(done.reduce((sum, r) => sum + percent(r.shown!.score, r.shown!.maxScore), 0) / done.length) : null;
  const toMark = attempts.filter((x) => x.status === 'SUBMITTED' && x.needsMarking).length;

  return (
    <div className="al-page">
      <Link href={path('/admin/assessments')} className="as-back"><ArrowLeft size={16} aria-hidden="true" className="flip-rtl" />{m.admin.assessmentsLabel}</Link>
      <header className="al-heading">
        <div><span className="welcome-label">{test ? t.test : t.worksheet} · {a.grade.name}</span><h1 dir="auto">{a.title}</h1><p>{t.resultsIntro}</p></div>
        <div className="al-heading-actions"><Link className="al-button al-button-secondary" href={path(`/admin/assessments/${a.id}/edit`)}><Pencil size={16} aria-hidden="true" />{t.edit}</Link></div>
      </header>
      <section className="al-stats">
        <div className="al-stat"><span><strong>{done.length} / {students.length}</strong><small>{t.handedIn}</small></span></div>
        <div className="al-stat"><span><strong>{average === null ? '—' : `${average}%`}</strong><small>{test ? t.averageScore : t.averageBest}</small></span></div>
        <div className="al-stat is-draft"><span><strong>{toMark}</strong><small>{t.needMarking}</small></span></div>
      </section>
      <section className="al-panel">
        {students.length === 0 ? <div className="al-empty"><p>{t.noStudents}</p></div> : (
          <table className="al-table as-results">
            <thead><tr><th scope="col">{t.student}</th><th scope="col">{t.status}</th><th scope="col">{t.score}</th>{!test && <th scope="col">{t.tries}</th>}<th scope="col">{t.submitted}</th></tr></thead>
            <tbody>
              {rows.map(({ student, shown, tries, inProgress }) => (
                <tr key={student.id}>
                  <td><strong dir="auto">{student.fullName}</strong><br /><small dir="ltr">@{student.username}</small></td>
                  <td>{shown ? (shown.needsMarking ? <span className="al-badge is-draft">{t.needsMarking}</span> : <span className="al-badge is-published">{t.done}</span>) : inProgress ? <span className="al-badge">{t.inProgress}</span> : <span className="as-muted">{t.notStarted}</span>}</td>
                  <td>{shown ? <Link href={path(`/admin/assessments/${a.id}/results/${shown.id}`)}>{fmt(t.scoreLine, { score: shown.score ?? 0, max: shown.maxScore, n: percent(shown.score, shown.maxScore) })}</Link> : '—'}</td>
                  {!test && <td>{tries || '—'}</td>}
                  <td>{shown?.submittedAt ? formatDateTime(shown.submittedAt, intl) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
