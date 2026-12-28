'use client';

import Image from 'next/image';
import Link from 'next/link';
import { BookOpen, Building2, CalendarDays, ChevronDown, Menu, Palette, UserRound, UsersRound, X, type LucideIcon } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LanguageSwitcher, useI18n } from '@/i18n/client';
import { splitLocale } from '@/i18n/locales.mjs';
import { mediaUrl } from '@/lib/media-url.mjs';
import type { Messages } from '@/i18n/messages/en';

type Label = keyof Messages['nav'];
type NavLink = { href: string; label: Label };
type NavGroup = { id: string; label: Label; links: (NavLink & { text: Label; Icon: LucideIcon })[] };

// Home is the logo; the library is the gold button. Staff Login is an icon on
// computers and the last link of the phone/tablet menu (and small in the footer).
const navigation: (NavLink | NavGroup)[] = [
  { id: 'about', label: 'about', links: [
    { href: '/about', label: 'ourSchool', text: 'ourSchoolText', Icon: Building2 },
    { href: '/staff', label: 'staff', text: 'staffText', Icon: UsersRound },
  ] },
  { href: '/academics', label: 'academics' },
  { id: 'life', label: 'schoolLife', links: [
    { href: '/activities', label: 'activities', text: 'activitiesText', Icon: CalendarDays },
    { href: '/students', label: 'studentWork', text: 'studentWorkText', Icon: Palette },
  ] },
  { href: '/news', label: 'news' },
  { href: '/contact', label: 'contact' },
];

// Must match the breakpoint in globals.css ("WLA school header & navigation").
const DESKTOP_QUERY = '(min-width: 1200px)';

function subscribeToScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
}

export function SchoolNavigation({ logoImagePath, logoImageAlt }: { logoImagePath: string | null; logoImageAlt: string | null }) {
  const pathname = usePathname();
  const { m, path } = useI18n();
  const current = splitLocale(pathname).rest; // the page without its /en, /am… prefix
  // Both menus are "open for" a specific route, so they close automatically after
  // any navigation (link tap, back/forward) without an extra effect.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [groupFor, setGroupFor] = useState<{ id: string; pathname: string } | null>(null);
  const open = openFor === pathname;
  const group = groupFor?.pathname === pathname ? groupFor.id : null;
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // On the home page the header is see-through over the photo until the page is scrolled.
  const scrolled = useSyncExternalStore(subscribeToScroll, () => window.scrollY > 40, () => false);
  const overPhoto = current === '/' && !scrolled && !open;

  function close() {
    setOpenFor(null);
    setGroupFor(null);
  }

  // Phone/tablet menu: Escape closes it and the page behind does not scroll.
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenFor(null);
      toggleRef.current?.focus();
    }

    // Switching to the desktop layout (rotation, window resize) closes the panel.
    const desktop = window.matchMedia(DESKTOP_QUERY);
    function handleBreakpoint(event: MediaQueryListEvent) {
      if (event.matches) setOpenFor(null);
    }

    // Lock background scrolling. iOS Safari needs the lock on <html> as well as <body>.
    const root = document.documentElement;
    const previousRoot = root.style.overflow;
    const previousBody = document.body.style.overflow;
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    document.addEventListener('keydown', handleKeyDown);
    desktop.addEventListener('change', handleBreakpoint);

    return () => {
      root.style.overflow = previousRoot;
      document.body.style.overflow = previousBody;
      document.removeEventListener('keydown', handleKeyDown);
      desktop.removeEventListener('change', handleBreakpoint);
    };
  }, [open]);

  // Desktop dropdown: Escape or a click elsewhere closes it.
  useEffect(() => {
    if (!group) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      headerRef.current?.querySelector<HTMLElement>(`[aria-controls="site-nav-${group}"]`)?.focus();
      setGroupFor(null);
    }
    function handlePointer(event: PointerEvent) {
      if (!(event.target as Element).closest?.('.site-nav-group')) setGroupFor(null);
    }
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [group]);

  // Keyboard users tabbing out of an open menu close it instead of continuing behind it.
  function handleBlur(event: React.FocusEvent<HTMLElement>) {
    const next = event.relatedTarget as Element | null;
    if (!next) return;
    if (open && !headerRef.current?.contains(next)) close();
    else if (group && !next.closest('.site-nav-group')) setGroupFor(null);
  }

  const isActive = (href: string) => current === href || current.startsWith(`${href}/`);
  const libraryActive = isActive('/library');
  const staffLogin = path('/login?mode=ADMIN');

  return (
    <header
      ref={headerRef}
      className={`school-header${overPhoto ? ' school-header-over' : ''}${open ? ' school-header-menu-open' : ''}`}
      onBlur={handleBlur}
    >
      <div className="school-header-inner">
        <Link href={path('/')} className="school-brand" onClick={close} aria-label={m.nav.homeLabel} aria-current={current === '/' ? 'page' : undefined}>
          <Image
            src={logoImagePath ? mediaUrl('logo', logoImagePath) : '/images/wla-emblem.png'}
            alt={logoImageAlt || m.common.schoolName}
            width={58}
            height={58}
            priority
          />
          <span className="school-brand-name">
            {/* The brand stays in Latin letters and left-to-right in every language. */}
            <span className="school-brand-words" dir="ltr">{m.common.brandFirst} <b>{m.common.brandSecond}</b></span>
            <small>{m.common.gradesUpper}</small>
          </span>
        </Link>

        <LanguageSwitcher className="school-lang-switch" />

        <Link href={staffLogin} className="school-staff-icon" aria-label={m.nav.adminLogin} onClick={close}>
          <UserRound size={19} aria-hidden="true" />
          <span className="school-staff-tip" aria-hidden="true">{m.nav.adminLogin}</span>
        </Link>

        <button
          ref={toggleRef}
          className="school-menu-toggle"
          type="button"
          aria-label={open ? m.nav.closeMenu : m.nav.openMenu}
          aria-expanded={open}
          aria-controls="school-main-navigation"
          onClick={() => setOpenFor(open ? null : pathname)}
        >
          {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>

        <nav id="school-main-navigation" className={`site-nav${open ? ' is-open' : ''}`} aria-label={m.nav.mainNavigation}>
          {navigation.map((entry) => {
            if ('href' in entry) {
              const active = isActive(entry.href);
              return <Link key={entry.href} href={path(entry.href)} className={`site-nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={close}>{m.nav[entry.label]}</Link>;
            }
            const expanded = group === entry.id;
            const active = entry.links.some((link) => isActive(link.href));
            return (
              <div className="site-nav-group" key={entry.id}>
                <button
                  type="button"
                  className={`site-nav-link site-nav-group-button${active ? ' is-active' : ''}`}
                  aria-expanded={expanded}
                  aria-controls={`site-nav-${entry.id}`}
                  onClick={() => setGroupFor(expanded ? null : { id: entry.id, pathname })}
                >
                  {m.nav[entry.label]} <ChevronDown size={15} aria-hidden="true" />
                </button>
                {/* Phones and tablets show every group open, under a plain heading. */}
                <p className="site-nav-heading">{m.nav[entry.label]}</p>
                <div id={`site-nav-${entry.id}`} className={`site-nav-panel${expanded ? ' is-open' : ''}`}>
                  {entry.links.map(({ href, label, text, Icon }) => (
                    <Link key={href} href={path(href)} className={`site-nav-item${isActive(href) ? ' is-active' : ''}`} aria-current={isActive(href) ? 'page' : undefined} onClick={close}>
                      <span className="site-nav-item-icon"><Icon size={20} aria-hidden="true" /></span>
                      <span><strong>{m.nav[label]}</strong><small>{m.nav[text]}</small></span>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
          <Link href={path('/library')} className="site-nav-library" aria-current={libraryActive ? 'page' : undefined} onClick={close}>
            <BookOpen size={17} aria-hidden="true" />{m.nav.library}
          </Link>
          <Link href={staffLogin} className="site-nav-staff" onClick={close}>
            <UserRound size={19} aria-hidden="true" />{m.nav.adminLogin}
          </Link>
        </nav>
      </div>
    </header>
  );
}
