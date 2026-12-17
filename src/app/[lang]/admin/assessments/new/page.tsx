import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getI18n } from '@/i18n/page';
import { getStaff, staffGrades } from '@/lib/assessments';
import AssessmentEditor from '../assessment-editor';
import '../assessments.css';

export default async function NewAssessmentPage({ searchParams }: PageProps<'/[lang]/admin/assessments/new'>) {
  const { m, path } = await getI18n();
  const staff = await getStaff();
  if (!staff) redirect(path('/'));
  const t = m.admin.assess;
  const kind = (await searchParams).kind === 'TEST' ? 'TEST' : 'WORKSHEET';
  const grades = await staffGrades(staff);
  return (
    <div className="al-page">
      <Link href={path('/admin/assessments')} className="as-back"><ArrowLeft size={16} aria-hidden="true" className="flip-rtl" />{m.admin.assessmentsLabel}</Link>
      <header className="al-heading"><div><span className="welcome-label">{t.eyebrow}</span><h1>{kind === 'TEST' ? t.newTest : t.newWorksheet}</h1></div></header>
      {grades.length === 0 ? <p className="as-warning">{staff.role === 'TEACHER' ? t.noGradesTeacher : t.noGradesAdmin}</p> : (
        <AssessmentEditor grades={grades} locked={false} initial={{ kind, title: '', instructions: '', gradeId: grades[0].id, subjectId: '', timeLimitMinutes: null, opensAt: null, closesAt: null, isPublished: false, questions: [] }} />
      )}
    </div>
  );
}
