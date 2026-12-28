import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ClipboardCheck, ClipboardList, Plus } from 'lucide-react';
import { formatDateTime } from '@/i18n/format';
import { fmt, plural } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { availability } from '@/lib/assessment-grading.mjs';
import { getStaff, gradeScope, questionsOf } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import AssessmentRowActions from './row-actions';
import './assessments.css';

export default async function AdminAssessmentsPage({ searchParams }: PageProps<'/[lang]/admin/assessments'>) {
  const { m, path, intl } = await getI18n();
  const staff = await getStaff();
  if (!staff) redirect(path('/'));
  const t = m.admin.assess;
  const query = await searchParams;
  const grade = typeof query.grade === 'string' ? query.grade : '';
  const kind = query.kind === 'TEST' || query.kind === 'WORKSHEET' ? query.kind : '';

  const [grades, items] = await Promise.all([
    prisma.grade.findMany({ where: staff.gradeIds === null ? {} : { id: { in: staff.gradeIds } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.assessment.findMany({
      where: { ...gradeScope(staff), ...(grade ? { gradeId: grade } : {}), ...(kind ? { kind } : {}) },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      select: {
        id: true, kind: true, title: true, isPublished: true, questions: true, totalPoints: true, opensAt: true, closesAt: true, updatedAt: true,
        grade: { select: { name: true } }, subject: { select: { name: true } }, createdBy: { select: { fullName: true } },
        _count: { select: { attempts: { where: { status: 'SUBMITTED' } } } },
      },
    }),
  ]);
  const ids = items.map((a) => a.id);
  const pending = ids.length ? await prisma.assessmentAttempt.groupBy({ by: ['assessmentId'], where: { assessmentId: { in: ids }, needsMarking: true, status: 'SUBMITTED' }, _count: { _all: true } }) : [];
  const toMark = new Map(pending.map((p) => [p.assessmentId, p._count._all]));
  const filterHref = (changes: Record<string, string>) => {
    const params = new URLSearchParams({ ...(grade ? { grade } : {}), ...(kind ? { kind } : {}), ...changes });
    for (const [key, value] of [...params]) if (!value) params.delete(key);
    const qs = params.toString();
    return path(`/admin/assessments${qs ? `?${qs}` : ''}`);
  };

  return (
    <div className="al-page">
      <header className="al-heading">
        <div>
          <span className="welcome-label">{t.eyebrow}</span>
          <h1>{m.admin.assessmentsLabel}</h1>
          <p>{staff.role === 'TEACHER' ? t.introTeacher : t.introAdmin}</p>
        </div>
        <div className="al-heading-actions">
          <Link href={path('/admin/assessments/new?kind=WORKSHEET')} className="al-button al-button-secondary"><ClipboardList size={16} aria-hidden="true" />{t.newWorksheet}</Link>
          <Link href={path('/admin/assessments/new?kind=TEST')} className="al-button al-button-primary"><Plus size={16} aria-hidden="true" />{t.newTest}</Link>
        </div>
      </header>

      {staff.role === 'TEACHER' && grades.length === 0 && <p className="as-warning">{t.noGradesTeacher}</p>}

      <section className="al-panel">
        <nav className="as-filters" aria-label={t.filters}>
          <span>{m.admin.books.grade}:</span>
          <Link className={`as-chip${!grade ? ' is-active' : ''}`} href={filterHref({ grade: '' })}>{m.admin.books.allGrades}</Link>
          {grades.map((g) => <Link key={g.id} className={`as-chip${grade === g.id ? ' is-active' : ''}`} href={filterHref({ grade: g.id })}>{g.name}</Link>)}
          <span className="as-filter-gap">{t.type}:</span>
          <Link className={`as-chip${!kind ? ' is-active' : ''}`} href={filterHref({ kind: '' })}>{t.all}</Link>
          <Link className={`as-chip${kind === 'WORKSHEET' ? ' is-active' : ''}`} href={filterHref({ kind: 'WORKSHEET' })}>{t.worksheets}</Link>
          <Link className={`as-chip${kind === 'TEST' ? ' is-active' : ''}`} href={filterHref({ kind: 'TEST' })}>{t.tests}</Link>
        </nav>

        {items.length === 0 ? (
          <div className="al-empty"><ClipboardList size={28} aria-hidden="true" /><h2>{t.emptyTitle}</h2><p>{t.emptyText}</p></div>
        ) : (
          <ul className="as-list">
            {items.map((a) => {
              const test = a.kind === 'TEST';
              const state = test ? availability(a) : 'open';
              const marking = toMark.get(a.id) ?? 0;
              return (
                <li key={a.id} className="as-row">
                  <span className={`as-kind${test ? ' is-test' : ''}`} aria-hidden="true">{test ? <ClipboardCheck size={18} /> : <ClipboardList size={18} />}</span>
                  <div className="as-main">
                    <Link href={path(`/admin/assessments/${a.id}/edit`)} className="as-title" dir="auto">{a.title}</Link>
                    <small>
                      {test ? t.test : t.worksheet} · {a.grade.name}{a.subject ? <> · <span dir="auto">{a.subject.name}</span></> : null} · {plural(questionsOf(a.questions).length, t.questionCount)} · {plural(a.totalPoints, t.pointCount)}
                    </small>
                    <small>
                      {test && a.opensAt && state === 'upcoming' && <>{fmt(t.opensOn, { date: formatDateTime(a.opensAt, intl) })} · </>}
                      {test && a.closesAt && <>{fmt(state === 'closed' ? t.closedOn : t.closesOn, { date: formatDateTime(a.closesAt, intl) })} · </>}
                      {fmt(t.by, { name: a.createdBy.fullName })}
                    </small>
                  </div>
                  <div className="as-stats">
                    <span className={`al-badge ${a.isPublished ? 'is-published' : 'is-draft'}`}>{a.isPublished ? m.admin.published : m.admin.draft}</span>
                    <Link href={path(`/admin/assessments/${a.id}/results`)} className="as-count">{plural(a._count.attempts, t.submissions)}</Link>
                    {marking > 0 && <Link href={path(`/admin/assessments/${a.id}/results`)} className="as-count is-marking">{plural(marking, t.toMark)}</Link>}
                  </div>
                  <AssessmentRowActions id={a.id} title={a.title} isPublished={a.isPublished} canDelete={a._count.attempts === 0} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
