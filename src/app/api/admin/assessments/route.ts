import * as z from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { localizedJson } from '@/i18n/server';
import { LIMITS, sameQuestions, validateQuestions } from '@/lib/assessment-grading.mjs';
import { canManageGrade, getStaff, questionsOf } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });
const optionalDate = z.string().datetime({ offset: true }).nullable().optional();

const Body = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  kind: z.enum(['WORKSHEET', 'TEST']),
  title: z.string().trim().min(2).max(160),
  instructions: z.string().trim().max(3000).optional().nullable(),
  gradeId: z.string().trim().min(1).max(100),
  subjectId: z.string().trim().max(100).optional().nullable(),
  timeLimitMinutes: z.number().int().min(1).max(LIMITS.timeLimitMinutes).nullable().optional(),
  opensAt: optionalDate,
  closesAt: optionalDate,
  isPublished: z.boolean(),
  questions: z.unknown(),
});

/** Creates (POST) or updates (PUT) a worksheet or test. Staff only, for grades they teach. */
async function save(request: Request, update: boolean) {
  const staff = await getStaff();
  if (!staff) return json({ error: 'Authentication required.' }, 401);
  const parsed = Body.safeParse(await readJsonBody(request, 1_000_000));
  if (!parsed.success) return json({ error: 'Check the title, grade, time limit and dates.' }, 400);
  const input = parsed.data;
  if (update && !input.id) return json({ error: 'Invalid request.' }, 400);

  if (!canManageGrade(staff, input.gradeId)) return json({ error: 'You can only manage worksheets and tests for the grades you teach.' }, 403);
  const grade = await prisma.grade.findUnique({ where: { id: input.gradeId }, select: { id: true } });
  if (!grade) return json({ error: 'Choose an existing grade.' }, 400);
  const subjectId = input.subjectId || null;
  if (subjectId) {
    const subject = await prisma.subject.findUnique({ where: { id: subjectId }, select: { gradeId: true } });
    if (!subject || subject.gradeId !== input.gradeId) return json({ error: 'Choose a subject that belongs to the selected grade.' }, 400);
  }

  const checked = validateQuestions(input.questions);
  if (!checked.ok) return json({ error: checked.error }, 400);

  // Dates and time limits apply to tests only.
  const test = input.kind === 'TEST';
  const opensAt = test && input.opensAt ? new Date(input.opensAt) : null;
  const closesAt = test && input.closesAt ? new Date(input.closesAt) : null;
  if (opensAt && closesAt && closesAt <= opensAt) return json({ error: 'The closing time must be after the opening time.' }, 400);

  const data = {
    kind: input.kind,
    title: input.title,
    instructions: input.instructions || null,
    gradeId: input.gradeId,
    subjectId,
    questions: checked.value as unknown as Prisma.InputJsonValue,
    totalPoints: checked.totalPoints,
    timeLimitMinutes: test ? input.timeLimitMinutes ?? null : null,
    opensAt,
    closesAt,
    isPublished: input.isPublished,
  };

  if (!update) {
    const created = await prisma.assessment.create({ data: { ...data, createdById: staff.id }, select: { id: true } });
    return json({ id: created.id, message: 'Saved.' }, 201);
  }

  const existing = await prisma.assessment.findUnique({
    where: { id: input.id },
    select: { gradeId: true, kind: true, questions: true, _count: { select: { attempts: { where: { status: 'SUBMITTED' } } } } },
  });
  if (!existing || !canManageGrade(staff, existing.gradeId)) return json({ error: 'This worksheet or test was not found.' }, 404);
  // Once students have handed in answers, the questions, grade and type stay as they were
  // so every result keeps matching what the student saw.
  if (existing._count.attempts > 0) {
    if (!sameQuestions(questionsOf(existing.questions), checked.value) || existing.kind !== input.kind || existing.gradeId !== input.gradeId) {
      return json({ error: 'Students have already handed in answers, so the questions, grade and type cannot change. You can still change the title, instructions, dates and publishing.' }, 409);
    }
  }
  await prisma.assessment.update({ where: { id: input.id }, data, select: { id: true } });
  return json({ id: input.id, message: 'Saved.' });
}

export const POST = (request: Request) => save(request, false);
export const PUT = (request: Request) => save(request, true);

/** Deletes a worksheet or test that nobody has handed in yet. */
export async function DELETE(request: Request) {
  const staff = await getStaff();
  if (!staff) return json({ error: 'Authentication required.' }, 401);
  const parsed = z.object({ id: z.string().trim().min(1).max(100) }).safeParse(await readJsonBody(request));
  if (!parsed.success) return json({ error: 'Invalid request.' }, 400);
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ gradeId: string }[]>`SELECT "gradeId" FROM "Assessment" WHERE "id" = ${parsed.data.id} FOR UPDATE`;
    if (!row || !canManageGrade(staff, row.gradeId)) return json({ error: 'This worksheet or test was not found.' }, 404);
    const submitted = await tx.assessmentAttempt.count({ where: { assessmentId: parsed.data.id, status: 'SUBMITTED' } });
    if (submitted > 0) return json({ error: 'Students have handed in answers, so this cannot be deleted. Unpublish it instead.' }, 409);
    await tx.assessment.delete({ where: { id: parsed.data.id } });
    return json({ message: 'Deleted.' });
  });
}
