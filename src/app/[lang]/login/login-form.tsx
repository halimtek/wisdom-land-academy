"use client";

import { useActionState, useState } from "react";
import Link from 'next/link';
import { Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { login } from "@/app/actions/auth";
import { useI18n } from "@/i18n/client";
import { LoginShell } from "./login-shell";

export default function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  const [showPassword, setShowPassword] = useState(false);
  const { m, path } = useI18n();
  const t = m.login;
  const loginMode = 'ADMIN';
  return (
    <LoginShell heading={t.title} intro={t.intro}>
      <form action={action} className="login-form">
        <input type="hidden" name="loginMode" value={loginMode} />
        <label htmlFor="username">{t.username}</label><div className="input-wrap"><UserRound size={18} aria-hidden="true" /><input id="username" name="username" autoComplete="username" placeholder={t.usernamePlaceholder} required maxLength={80} /></div>
        <label htmlFor="password">{t.password}</label><div className="input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder={t.passwordPlaceholder} required maxLength={256} /><button className="reveal-button" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? t.hidePassword : t.showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        {state.error && <p className="form-error" role="alert">{state.error}</p>}
        <button className="submit-button" type="submit" disabled={pending}>{pending ? t.signingIn : t.signIn}<span aria-hidden="true" className="flip-rtl">→</span></button>
      </form>
      <Link className="login-forgot" href={path('/login/reset')}>{t.forgotPassword}</Link>
      <div className="login-help"><span className="help-dot" />{t.help}</div>
    </LoginShell>
  );
}
