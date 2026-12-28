'use server';

import argon2 from 'argon2';
import * as z from 'zod';
import { localizeResult } from '@/i18n/server';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export type TeacherActionState = { error?: string; success?: string };

const CreateTeacher = z.object({
  username: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(256),
  confirmPassword: z.string().min(12).max(256),
  gradeIds: z.array(z.string().trim().min(1).max(100)).max(50),
}).refine((value) => value.password === value.confirmPassword, { path: ['confirmPassword'] });

async function createTeacherImpl(_state: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
  await requireRole('ADMIN');
  const parsed = CreateTeacher.safeParse({
    username: formData.get('username'), fullName: formData.get('fullName'), password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'), gradeIds: formData.getAll('gradeIds'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues.some((issue) => issue.path.includes('confirmPassword')) ? 'Passwords do not match.' : 'Check the username, name, grades, and password. Passwords must be at least 12 characters.' };
  }
  const username = parsed.data.username.toLowerCase();
  const [existing, grades] = await Promise.all([
    prisma.user.findFirst({ where: { username: { equals: username, mode: 'insensitive' } }, select: { id: true } }),
    prisma.grade.findMany({ where: { id: { in: parsed.data.gradeIds } }, select: { id: true } }),
  ]);
  if (existing) return { error: 'That username is already in use.' };
  if (grades.length !== new Set(parsed.data.gradeIds).size) return { error: 'Choose an existing grade.' };
  const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });
  try {
    await prisma.user.create({
      data: { username, fullName: parsed.data.fullName, passwordHash, role: 'TEACHER', teacherGrades: { create: grades.map((g) => ({ gradeId: g.id })) } },
      select: { id: true },
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') return { error: 'That username is already in use.' };
    throw error;
  }
  return { success: `Teacher account @${username} created. Share the temporary password through your school-approved channel.` };
}

async function setTeacherGradesImpl(_state: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
  await requireRole('ADMIN');
  const parsed = z.object({ teacherId: z.string().trim().min(1).max(100), gradeIds: z.array(z.string().trim().min(1).max(100)).max(50) })
    .safeParse({ teacherId: formData.get('teacherId'), gradeIds: formData.getAll('gradeIds') });
  if (!parsed.success) return { error: 'Invalid request.' };
  const teacher = await prisma.user.findUnique({ where: { id: parsed.data.teacherId }, select: { role: true, fullName: true } });
  if (!teacher || teacher.role !== 'TEACHER') return { error: 'Teacher not found.' };
  const grades = await prisma.grade.findMany({ where: { id: { in: parsed.data.gradeIds } }, select: { id: true } });
  await prisma.$transaction([
    prisma.teacherGrade.deleteMany({ where: { teacherId: parsed.data.teacherId } }),
    prisma.teacherGrade.createMany({ data: grades.map((g) => ({ teacherId: parsed.data.teacherId, gradeId: g.id })) }),
  ]);
  return { success: `Grades saved for ${teacher.fullName}.` };
}

// Exported actions return their messages in the visitor's language.
export async function createTeacher(...args: Parameters<typeof createTeacherImpl>) { return localizeResult(await createTeacherImpl(...args)); }
export async function setTeacherGrades(...args: Parameters<typeof setTeacherGradesImpl>) { return localizeResult(await setTeacherGradesImpl(...args)); }
