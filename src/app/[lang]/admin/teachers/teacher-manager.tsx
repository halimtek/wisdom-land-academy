'use client';

import { Plus, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef } from 'react';
import { createTeacher, setTeacherGrades, type TeacherActionState } from '@/app/actions/teachers';
import { useI18n } from '@/i18n/client';
import { plural } from '@/i18n/locales.mjs';

type Grade = { id: string; name: string };
type Teacher = { id: string; fullName: string; username: string; gradeIds: string[]; assessments: number };

export default function TeacherManager({ grades, teachers }: { grades: Grade[]; teachers: Teacher[] }) {
  const { m } = useI18n();
  const t = m.admin.teachers;
  const router = useRouter();
  const [state, action, pending] = useActionState(createTeacher, {} as TeacherActionState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.success) { formRef.current?.reset(); router.refresh(); } }, [router, state]);

  return <>
    <section className="student-create-panel" aria-labelledby="create-teacher-heading">
      <div className="form-section-title"><span className="add-icon" aria-hidden="true"><Plus size={18} /></span><div><h2 id="create-teacher-heading">{t.createTitle}</h2><p>{t.createIntro}</p></div></div>
      <form action={action} className="student-create-form" ref={formRef}>
        <label className="form-field">{m.admin.students.fullName}<input name="fullName" autoComplete="off" required minLength={2} maxLength={120} /></label>
        <label className="form-field">{m.admin.students.username}<input name="username" autoComplete="off" required minLength={3} maxLength={80} pattern="[A-Za-z0-9._-]+" dir="ltr" /><span className="file-note">{m.admin.students.usernameHint}</span></label>
        <label className="form-field">{m.admin.students.password}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
        <label className="form-field">{m.admin.students.confirmPassword}<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
        <fieldset className="form-field form-field-wide as-grade-picks"><legend>{t.grades}</legend><GradeChecks grades={grades} selected={[]} /></fieldset>
        <div className="student-create-footer">
          <p className={state.error ? 'action-feedback error' : 'action-feedback'} role={state.error ? 'alert' : 'status'} aria-live="polite">{state.error ?? state.success ?? t.shareHint}</p>
          <button className="primary-action" type="submit" disabled={pending}>{pending ? m.admin.students.creating : t.create}</button>
        </div>
      </form>
    </section>

    <section className="managed-books student-list-section" aria-labelledby="teacher-list-heading">
      <div className="section-heading"><div><span className="welcome-label">{t.listEyebrow}</span><h2 id="teacher-list-heading">{t.title}</h2></div></div>
      {teachers.length ? <div className="student-admin-list">{teachers.map((teacher) => <TeacherRow key={teacher.id} teacher={teacher} grades={grades} />)}</div> : <div className="empty-admin"><p>{t.empty}</p></div>}
    </section>
  </>;
}

function GradeChecks({ grades, selected }: { grades: Grade[]; selected: string[] }) {
  return <div className="as-grade-list">{grades.map((g) => <label key={g.id} className="consent-check"><input type="checkbox" name="gradeIds" value={g.id} defaultChecked={selected.includes(g.id)} /><span>{g.name}</span></label>)}</div>;
}

function TeacherRow({ teacher, grades }: { teacher: Teacher; grades: Grade[] }) {
  const { m } = useI18n();
  const t = m.admin.teachers;
  const router = useRouter();
  const [state, action, pending] = useActionState(setTeacherGrades, {} as TeacherActionState);
  useEffect(() => { if (state.success) router.refresh(); }, [router, state]);
  return (
    <article className="student-admin-row as-teacher-row">
      <span className="student-avatar" aria-hidden="true">{teacher.fullName.trim().charAt(0).toUpperCase()}</span>
      <span className="student-admin-name"><strong dir="auto">{teacher.fullName}</strong><small dir="ltr">@{teacher.username}</small><small>{plural(teacher.assessments, t.written)}</small></span>
      <form action={action} className="as-teacher-grades">
        <input type="hidden" name="teacherId" value={teacher.id} />
        <GradeChecks grades={grades} selected={teacher.gradeIds} />
        <button className="secondary-action" disabled={pending}><Save size={14} aria-hidden="true" />{pending ? m.common.saving : t.saveGrades}</button>
        {(state.error || state.success) && <span className={state.error ? 'action-feedback error' : 'action-feedback'} role="status">{state.error ?? state.success}</span>}
      </form>
    </article>
  );
}
