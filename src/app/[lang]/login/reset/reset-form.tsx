'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, KeyRound, LockKeyhole, UserRound } from 'lucide-react';
import { resetPassword } from '@/app/actions/password-reset';
import { useI18n } from '@/i18n/client';
import { LoginShell } from '../login-shell';

export default function ResetForm() {
  const [state, action, pending] = useActionState(resetPassword, {});
  const [show, setShow] = useState(false);
  const { m, path } = useI18n();
  const t = m.login;
  const type = show ? 'text' : 'password';
  const signInHref = path('/login?mode=ADMIN');

  if (state.success) {
    return (
      <LoginShell heading={t.resetTitle} intro={state.success}>
        <Link className="submit-button login-reset-done" href={signInHref}>{t.signIn}<span aria-hidden="true" className="flip-rtl">→</span></Link>
      </LoginShell>
    );
  }

  return (
    <LoginShell heading={t.resetTitle} intro={t.resetIntro}>
      <form action={action} className="login-form">
        <label htmlFor="username">{t.username}</label>
        <div className="input-wrap"><UserRound size={18} aria-hidden="true" /><input id="username" name="username" defaultValue={state.username} autoComplete="username" placeholder={t.usernamePlaceholder} required maxLength={80} /></div>
        <label htmlFor="recoveryKey">{t.recoveryKey}</label>
        <div className="input-wrap"><KeyRound size={18} aria-hidden="true" /><input id="recoveryKey" name="recoveryKey" type={type} dir="ltr" autoComplete="off" spellCheck={false} required maxLength={256} /></div>
        <label htmlFor="password">{t.newPassword}</label>
        <div className="input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input id="password" name="password" type={type} autoComplete="new-password" aria-describedby="password-hint" required minLength={12} maxLength={256} /><button className="reveal-button" type="button" onClick={() => setShow(!show)} aria-label={show ? t.hidePassword : t.showPassword}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        <p className="login-field-hint" id="password-hint">{t.newPasswordHint}</p>
        <label htmlFor="confirmPassword">{t.confirmNewPassword}</label>
        <div className="input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input id="confirmPassword" name="confirmPassword" type={type} autoComplete="new-password" required minLength={12} maxLength={256} /></div>
        {state.error && <p className="form-error" role="alert">{state.error}</p>}
        <button className="submit-button" type="submit" disabled={pending}>{pending ? t.savingPassword : t.savePassword}<span aria-hidden="true" className="flip-rtl">→</span></button>
      </form>
      <Link className="login-forgot" href={signInHref}>{t.backToSignIn}</Link>
    </LoginShell>
  );
}
