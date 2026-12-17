import { localizedJson } from '@/i18n/server';
import { cleanAnswers } from '@/lib/assessment-grading.mjs';
import { questionsOf, submitAttempt } from '@/lib/assessments';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { getReader, readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Autosave: stores the student's answers so far (nothing is marked until they hand in).
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reader = await getReader();
  if (!reader) return json({ error: 'Choose your name in “Who’s reading?” first.' }, 401);
  const { id } = await params;
  const body = await readJsonBody(request, 600_000) as { answers?: unknown } | null;
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400);

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id },
    select: { userId: true, status: true, deadlineAt: true, assessment: { select: { questions: true } } },
  });
  if (!attempt || attempt.userId !== reader.id) return json({ error: 'This attempt was not found.' }, 404);
  if (attempt.status !== 'IN_PROGRESS') return json({ error: 'This attempt has already been handed in.', submitted: true }, 409);
  if (attempt.deadlineAt && Date.now() > attempt.deadlineAt.getTime()) {
    await submitAttempt(id);
    return json({ error: 'Time is up. Your saved answers were handed in.', submitted: true }, 409);
  }

  const answers = cleanAnswers(questionsOf(attempt.assessment.questions), body.answers);
  // Only an attempt that is still in progress is updated (a parallel hand-in wins).
  const { count } = await prisma.assessmentAttempt.updateMany({ where: { id, status: 'IN_PROGRESS' }, data: { answers: answers as Prisma.InputJsonValue } });
  if (!count) return json({ error: 'This attempt has already been handed in.', submitted: true }, 409);
  return json({ ok: true, savedAt: new Date().toISOString() });
}
