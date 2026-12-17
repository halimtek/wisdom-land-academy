import * as z from 'zod';
import { localizedJson } from '@/i18n/server';
import { canManageGrade, getStaff } from '@/lib/assessments';
import { prisma } from '@/lib/prisma';
import { readJsonBody } from '@/lib/reader-auth';

const json = (body: object, status = 200) => localizedJson(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Publishes or unpublishes a worksheet or test (students see published ones only). */
export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return json({ error: 'Authentication required.' }, 401);
  const parsed = z.object({ id: z.string().trim().min(1).max(100), isPublished: z.boolean() }).safeParse(await readJsonBody(request));
  if (!parsed.success) return json({ error: 'Invalid request.' }, 400);
  const existing = await prisma.assessment.findUnique({ where: { id: parsed.data.id }, select: { gradeId: true } });
  if (!existing || !canManageGrade(staff, existing.gradeId)) return json({ error: 'This worksheet or test was not found.' }, 404);
  await prisma.assessment.update({ where: { id: parsed.data.id }, data: { isPublished: parsed.data.isPublished }, select: { id: true } });
  return json({ message: parsed.data.isPublished ? 'Published.' : 'Unpublished.' });
}
