'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LanguageSwitcher, useI18n } from '@/i18n/client';

/** The two-part frame shared by the sign-in and password-reset pages. */
export function LoginShell({ heading, intro, children }: { heading: string; intro: string; children: ReactNode }) {
  const { m, path } = useI18n();
  const t = m.login;
  return (
    <main className="login-shell">
      <section className="login-art" aria-label={m.common.schoolName}><div className="art-glow" />
        <div className="brand-lockup"><Image className="login-brand-logo" src="/images/wla-emblem.png" alt={m.common.emblemAlt} width={76} height={76} /><span>{m.common.brandFirst} <b>{m.common.brandSecond}</b></span></div>
        <div className="art-copy"><span className="eyebrow">{t.artEyebrow}</span><h1>{t.artLine1}<br />{t.artLine2} <em>{t.artEm}</em></h1><p>{t.artText}</p></div>
        <div className="art-footer"><span>{t.artFooter}</span></div>
      </section>
      <section className="login-panel">
        <div className="mobile-brand"><Image className="login-brand-logo" src="/images/wla-emblem.png" alt={m.common.emblemAlt} width={56} height={56} /><b>{m.common.schoolNameUpper}</b></div>
        <LanguageSwitcher className="login-lang-switch" />
        <div className="login-card"><div className="welcome-label">{m.common.schoolNameUpper}</div><h2>{heading}</h2><p className="login-intro">{intro}</p>
          {children}
        </div>
        <Link className="login-library-link" href={path('/library')}>{t.browseLibrary}</Link>
        <footer className="panel-footer"><span>{m.common.schoolName}</span><span>{t.secure}</span></footer>
      </section>
    </main>
  );
}
