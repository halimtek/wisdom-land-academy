import { plural } from '@/i18n/locales.mjs';
import { getI18n } from '@/i18n/page';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import TeacherManager from './teacher-manager';
import '../assessments/assessments.css';

export default async function AdminTeachersPage() {
  await requireRole('ADMIN');
  const { m } = await getI18n();
  const t = m.admin.teachers;
  const [grades, teachers] = await Promise.all([
    prisma.grade.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.user.findMany({
      where: { role: 'TEACHER' },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, username: true, teacherGrades: { select: { gradeId: true } }, _count: { select: { assessments: true } } },
    }),
  ]);
  return <>
    <div className="admin-page-heading"><div><span className="welcome-label">{t.eyebrow}</span><h1>{t.title}</h1><p>{t.intro}</p></div><span className="count-badge">{plural(teachers.length, t.count)}</span></div>
    <TeacherManager grades={grades} teachers={teachers.map((teacher) => ({ id: teacher.id, fullName: teacher.fullName, username: teacher.username, gradeIds: teacher.teacherGrades.map((g) => g.gradeId), assessments: teacher._count.assessments }))} />
  </>;
}
