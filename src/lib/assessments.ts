import 'server-only';

import type { Prisma } from '@/generated/prisma/client';
import { attemptDeadline, cleanAnswers, gradeAttempt, type Answers, type Question } from '@/lib/assessment-grading.mjs';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/** A signed-in administrator or teacher. `gradeIds` is null for administrators (all grades). */
export type Staff = { id: string; fullName: string; role: 'ADMIN' | 'TEACHER'; gradeIds: string[] | null };

export async function getStaff(): Promise<Staff | null> {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'ADMIN' && user.role !== 'TEACHER')) return null;
  if (user.role === 'ADMIN') return { id: user.id, fullName: user.fullName, role: 'ADMIN', gradeIds: null };
  const grades = await prisma.teacherGrade.findMany({ where: { teacherId: user.id }, select: { gradeId: true } });
  return { id: user.id, fullName: user.fullName, role: 'TEACHER', gradeIds: grades.map((g) => g.gradeId) };
}

/** Prisma filter limiting assessments to the grades this staff member manages. */
export function gradeScope(staff: Staff): Prisma.AssessmentWhereInput {
  return staff.gradeIds === null ? {} : { gradeId: { in: staff.gradeIds } };
}

export function canManageGrade(staff: Staff, gradeId: string) {
  return staff.gradeIds === null || staff.gradeIds.includes(gradeId);
}

/** Grades (with subjects) this staff member can write worksheets and tests for. */
export function staffGrades(staff: Staff) {
  return prisma.grade.findMany({
    where: staff.gradeIds === null ? {} : { id: { in: staff.gradeIds } },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, subjects: { orderBy: { name: 'asc' }, select: { id: true, name: true } } },
  });
}

export const questionsOf = (value: Prisma.JsonValue) => (Array.isArray(value) ? value : []) as unknown as Question[];
export const answersOf = (value: Prisma.JsonValue | null | undefined) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Answers;

/** Seconds of grace after a deadline for answers already on their way (slow school Wi-Fi). */
export const DEADLINE_GRACE_MS = 60_000;

/**
 * Hands in an attempt and marks it. Safe to call more than once: only an attempt that
 * is still in progress is changed. `answers` (if given) replace the saved answers,
 * unless the deadline has passed, in which case the last saved answers count.
 * Returns false if the attempt was already submitted.
 */
export async function submitAttempt(attemptId: string, answers?: unknown): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AssessmentAttempt" WHERE "id" = ${attemptId} AND "status" = 'IN_PROGRESS' FOR UPDATE`;
    if (!row) return false;
    const attempt = await tx.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId }, select: { answers: true, deadlineAt: true, assessment: { select: { questions: true } } } });
    const late = attempt.deadlineAt && Date.now() > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS;
    const questions = questionsOf(attempt.assessment.questions);
    const finalAnswers = cleanAnswers(questions, answers === undefined || late ? answersOf(attempt.answers) : answers);
    const graded = gradeAttempt(questions, finalAnswers);
    await tx.assessmentAttempt.update({
      where: { id: attemptId },
      data: {
        status: 'SUBMITTED',
        answers: finalAnswers as Prisma.InputJsonValue,
        marks: graded.marks as Prisma.InputJsonValue,
        score: graded.score,
        maxScore: graded.maxScore,
        needsMarking: graded.needsMarking,
        submittedAt: new Date(),
      },
    });
    return true;
  });
}

/** Submits any of this student's attempts whose time ran out while they were away. */
export async function submitExpiredAttempts(userId: string) {
  const expired = await prisma.assessmentAttempt.findMany({
    where: { userId, status: 'IN_PROGRESS', deadlineAt: { lt: new Date(Date.now() - DEADLINE_GRACE_MS) } },
    select: { id: true },
  });
  for (const attempt of expired) await submitAttempt(attempt.id);
}

/** Hands in every attempt at one worksheet/test whose time ran out (for complete results). */
export async function submitExpiredForAssessment(assessmentId: string) {
  const expired = await prisma.assessmentAttempt.findMany({
    where: { assessmentId, status: 'IN_PROGRESS', deadlineAt: { lt: new Date(Date.now() - DEADLINE_GRACE_MS) } },
    select: { id: true },
  });
  for (const attempt of expired) await submitAttempt(attempt.id);
}

/** True once a timed attempt's deadline has passed. */
export function deadlinePassed(deadlineAt: Date | null | undefined) {
  return Boolean(deadlineAt && Date.now() > deadlineAt.getTime());
}

export { attemptDeadline };
