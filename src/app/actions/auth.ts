'use server';

import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import * as z from 'zod';
import { countLoginAttempt, createSession, destroySession, loginAttemptKey, loginLimits, requestIp } from '@/lib/auth';
import { localePath } from '@/i18n/locales.mjs';
import { localizeResult, requestLocale } from '@/i18n/server';
import { prisma } from '@/lib/prisma';

const LoginSchema = z.object({
  loginMode: z.literal('ADMIN'),
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
});

type LoginState = { error?: string };
let fallbackHash: Promise<string> | undefined;

export async function login(state: LoginState, formData: FormData): Promise<LoginState> {
  // Errors are returned in the visitor's language; success redirects to the admin area.
  return localizeResult(await attemptLogin(state, formData));
}

async function attemptLogin(_state: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({ loginMode: formData.get('loginMode'), username: formData.get('username'), password: formData.get('password') });
  if (!parsed.success) return { error: 'Choose an account type and enter your username and password.' };

  const { username, password } = parsed.data;
  const keyHash = loginAttemptKey(username, await requestIp());
  if (await countLoginAttempt(keyHash) > loginLimits.maxAttempts) {
    return { error: 'Too many attempts. Please wait 15 minutes and try again.' };
  }

  const user = await prisma.user.findUnique({ where: { username }, select: { id: true, passwordHash: true, role: true } });
  fallbackHash ??= argon2.hash(randomBytes(32));
  const validPassword = await argon2.verify(user?.passwordHash ?? await fallbackHash, password).catch(() => false);
  // Staff only: administrators and teachers. Students sign in through "Who's reading?".
  if (!user || !validPassword || (user.role !== 'ADMIN' && user.role !== 'TEACHER')) {
    return { error: 'The username or password is incorrect.' };
  }

  await prisma.loginAttempt.deleteMany({ where: { keyHash } });
  await createSession(user.id);
  // Teachers start in their worksheets and tests; administrators on the dashboard.
  redirect(localePath(await requestLocale(), user.role === 'TEACHER' ? '/admin/assessments' : '/admin'));
}

export async function logout() {
  await destroySession();
  redirect(localePath(await requestLocale(), '/'));
}
