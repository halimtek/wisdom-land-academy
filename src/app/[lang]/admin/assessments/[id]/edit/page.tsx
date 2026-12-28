import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { getI18n } from '@/i18n/page';
import { canManageGrade, getStaff, questionsOf, staffGrades } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import AssessmentEditor from '../../assessment-editor';
import '../../assessments.css';

export default async function EditAssessmentPage({ params }: PageProps<'/[lang]/admin/assessments/[id]/edit'>) {
  const { id } = await params;
  const { m, path } = await getI18n();
  const staff = await getStaff();
  if (!staff) redirect(path('/'));
  const t = m.admin.assess;
  const a = await prisma.assessment.findUnique({
    where: { id },
    select: { id: true, kind: true, title: true, instructions: true, gradeId: true, subjectId: true, timeLimitMinutes: true, opensAt: true, closesAt: true, isPublished: true, questions: true, _count: { select: { attempts: { where: { status: 'SUBMITTED' } } } } },
  });
  if (!a || !canManageGrade(staff, a.gradeId)) notFound();
  const grades = await staffGrades(staff);
  return (
    <div className="al-page">
      <Link href={path('/admin/assessments')} className="as-back"><ArrowLeft size={16} aria-hidden="true" className="flip-rtl" />{m.admin.assessmentsLabel}</Link>
      <header className="al-heading">
        <div><span className="welcome-label">{a.kind === 'TEST' ? t.test : t.worksheet}</span><h1 dir="auto">{a.title}</h1></div>
        <div className="al-heading-actions"><Link className="al-button al-button-secondary" href={path(`/admin/assessments/${a.id}/results`)}><BarChart3 size={16} aria-hidden="true" />{t.results}</Link></div>
      </header>
      <AssessmentEditor
        grades={grades}
        locked={a._count.attempts > 0}
        initial={{
          id: a.id, kind: a.kind, title: a.title, instructions: a.instructions ?? '', gradeId: a.gradeId, subjectId: a.subjectId ?? '',
          timeLimitMinutes: a.timeLimitMinutes, opensAt: a.opensAt?.toISOString() ?? null, closesAt: a.closesAt?.toISOString() ?? null,
          isPublished: a.isPublished, questions: questionsOf(a.questions),
        }}
      />
    </div>
  );
}
