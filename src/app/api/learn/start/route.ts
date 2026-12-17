import * as z from 'zod';
import { localizedJson } from '@/i18n/server';
import { availability } from '@/lib/assessment-grading.mjs';
import { attemptDeadline, submitAttempt } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { getReader, readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });
const Body = z.object({ assessmentId: z.string().trim().min(1).max(100) });

// Starts (or continues) the signed-in student's attempt at a worksheet or test.
export async function POST(request: Request) {
  const reader = await getReader();
  if (!reader) return json({ error: 'Choose your name in “Who’s reading?” first.' }, 401);
  const parsed = Body.safeParse(await readJsonBody(request));
  if (!parsed.success) return json({ error: 'Invalid request.' }, 400);

  const assessment = await prisma.assessment.findUnique({
    where: { id: parsed.data.assessmentId },
    select: { id: true, kind: true, gradeId: true, isPublished: true, totalPoints: true, timeLimitMinutes: true, opensAt: true, closesAt: true },
  });
  // Students only ever see published work for their own grade.
  if (!assessment || !assessment.isPublished || assessment.gradeId !== reader.gradeId) return json({ error: 'This worksheet or test is not available.' }, 404);

  const test = assessment.kind === 'TEST';
  const previous = await prisma.assessmentAttempt.findMany({
    where: { assessmentId: assessment.id, userId: reader.id },
    orderBy: { number: 'desc' },
    select: { id: true, number: true, status: true, deadlineAt: true },
  });
  const open = previous.find((a) => a.status === 'IN_PROGRESS');
  if (open) {
    // Time ran out while the student was away: hand in what was saved.
    if (open.deadlineAt && Date.now() > open.deadlineAt.getTime()) {
      await submitAttempt(open.id);
      return json({ error: 'Time is up. Your saved answers were handed in.', attemptId: open.id }, 409);
    }
    return json({ attemptId: open.id });
  }
  if (test && previous.length > 0) return json({ error: 'You have already taken this test.', attemptId: previous[0].id }, 409);

  if (test) {
    const state = availability(assessment);
    if (state === 'upcoming') return json({ error: 'This test has not opened yet.' }, 403);
    if (state === 'closed') return json({ error: 'This test is closed.' }, 403);
  }

  const startedAt = new Date();
  try {
    const attempt = await prisma.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        userId: reader.id,
        number: (previous[0]?.number ?? 0) + 1, // a test is always attempt 1 (unique key)
        maxScore: assessment.totalPoints,
        startedAt,
        deadlineAt: test ? attemptDeadline(startedAt, assessment.timeLimitMinutes, assessment.closesAt) : null,
      },
      select: { id: true },
    });
    return json({ attemptId: attempt.id });
  } catch (error) {
    // Two taps at once (or two devices): the unique key lets only one attempt through.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      const existing = await prisma.assessmentAttempt.findFirst({ where: { assessmentId: assessment.id, userId: reader.id, status: 'IN_PROGRESS' }, select: { id: true } });
      if (existing) return json({ attemptId: existing.id });
      return json({ error: 'You have already taken this test.' }, 409);
    }
    throw error;
  }
}
