import * as z from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { localizedJson } from '@/i18n/server';
import { applyTeacherMarks, type Marks } from '@/lib/assessment-grading.mjs';
import { canManageGrade, getStaff, questionsOf } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });
const Body = z.object({ marks: z.record(z.string().max(60), z.object({ points: z.number().finite(), feedback: z.string().max(1000).optional() })) });

/** Saves a teacher's marks for the written answers of one submitted attempt. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return json({ error: 'Authentication required.' }, 401);
  const { id } = await params;
  const parsed = Body.safeParse(await readJsonBody(request, 200_000));
  if (!parsed.success) return json({ error: 'Invalid request.' }, 400);

  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AssessmentAttempt" WHERE "id" = ${id} FOR UPDATE`;
    if (!row) return json({ error: 'This attempt was not found.' }, 404);
    const attempt = await tx.assessmentAttempt.findUniqueOrThrow({ where: { id }, select: { status: true, marks: true, assessment: { select: { gradeId: true, questions: true } } } });
    if (!canManageGrade(staff, attempt.assessment.gradeId)) return json({ error: 'This attempt was not found.' }, 404);
    if (attempt.status !== 'SUBMITTED') return json({ error: 'The student has not handed in this attempt yet.' }, 409);
    const result = applyTeacherMarks(questionsOf(attempt.assessment.questions), attempt.marks as Marks | null, parsed.data.marks);
    await tx.assessmentAttempt.update({
      where: { id },
      data: { marks: result.marks as Prisma.InputJsonValue, score: result.score, needsMarking: result.needsMarking, markedAt: new Date() },
    });
    return json({ message: 'Marks saved.', score: result.score, maxScore: result.maxScore, needsMarking: result.needsMarking });
  });
}
