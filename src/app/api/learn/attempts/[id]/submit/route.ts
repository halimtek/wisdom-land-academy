import { localizedJson } from '@/i18n/server';
import { submitAttempt } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { getReader, readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Hands in the attempt; it is marked on the server (students never see the answer key first).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reader = await getReader();
  if (!reader) return json({ error: 'Choose your name in “Who’s reading?” first.' }, 401);
  const { id } = await params;
  const body = await readJsonBody(request, 600_000) as { answers?: unknown } | null;
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400);

  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id }, select: { userId: true, status: true } });
  if (!attempt || attempt.userId !== reader.id) return json({ error: 'This attempt was not found.' }, 404);
  if (attempt.status !== 'IN_PROGRESS') return json({ ok: true, alreadySubmitted: true });
  try {
    await submitAttempt(id, body.answers);
  } catch (error) {
    console.error('[learn] submit failed', error);
    return json({ error: 'Your answers could not be saved. Check the connection and try again.' }, 503);
  }
  return json({ ok: true });
}
