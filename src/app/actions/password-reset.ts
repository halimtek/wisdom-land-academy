'use server';

import argon2 from 'argon2';
import * as z from 'zod';
import { countLoginAttempt, loginAttemptKey, loginLimits, requestIp } from '@/lib/auth';
import { localizeResult } from '@/i18n/server';
import { prisma } from '@/lib/prisma';
import { recoveryIsEnabled, recoveryKeyMatches } from '@/lib/recovery-key.mjs';

export type ResetState = { error?: string; success?: string; username?: string };

const ResetSchema = z.object({
  username: z.string().trim().min(1).max(80),
  recoveryKey: z.string().min(1).max(256),
  password: z.string().min(12).max(256),
  confirmPassword: z.string().max(256),
});

/**
 * Forgotten administrator password. The proof of identity is ADMIN_RECOVERY_KEY, a
 * server setting only the site owner knows; the site sends no email.
 */
export async function resetPassword(_state: ResetState, formData: FormData): Promise<ResetState> {
  const result = await localizeResult(await attemptReset(formData));
  const username = formData.get('username');
  // Keep the typed username after a mistake; keys and passwords are never sent back.
  return result.error && typeof username === 'string' ? { ...result, username: username.slice(0, 80) } : result;
}

async function attemptReset(formData: FormData): Promise<ResetState> {
  const configured = process.env.ADMIN_RECOVERY_KEY;
  if (!recoveryIsEnabled(configured)) return { error: 'Password reset is not set up on this website yet.' };

  const parsed = ResetSchema.safeParse(Object.fromEntries(['username', 'recoveryKey', 'password', 'confirmPassword'].map((name) => [name, formData.get(name)])));
  if (!parsed.success) return { error: 'Fill in every box. The new password must be at least 12 characters.' };
  const { username, recoveryKey, password, confirmPassword } = parsed.data;
  if (password !== confirmPassword) return { error: 'Passwords do not match.' };

  const ip = await requestIp();
  const keyHash = loginAttemptKey('password recovery', ip);
  if (await countLoginAttempt(keyHash) > loginLimits.maxAttempts) return { error: 'Too many attempts. Please wait 15 minutes and try again.' };

  const keyIsRight = recoveryKeyMatches(configured, recoveryKey);
  const user = keyIsRight ? await prisma.user.findUnique({ where: { username }, select: { id: true, role: true } }) : null;
  if (!user || user.role !== 'ADMIN') return { error: 'The username or recovery key is incorrect.' };

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash }, select: { id: true } }),
    // Anyone still signed in with the old password is signed out everywhere.
    prisma.session.deleteMany({ where: { userId: user.id } }),
    prisma.loginAttempt.deleteMany({ where: { keyHash: { in: [keyHash, loginAttemptKey(username, ip)] } } }),
  ]);
  return { success: 'Your password was changed. Sign in with the new one.' };
}
