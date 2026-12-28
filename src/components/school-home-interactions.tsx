'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export function SchoolReveal({ children }: { children: ReactNode }) {
  const revealRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = revealRef.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;

    element.classList.add('school-reveal-ready');
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.classList.add('school-reveal-visible');
      observer.disconnect();
    }, { rootMargin: '0px 0px -48px 0px', threshold: 0.08 });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return <div className="school-reveal" ref={revealRef}>{children}</div>;
}

/** Tabs with server-rendered content. Keyboard: arrow keys, Home and End move between tabs. */
export function SchoolTabs({ label, tabs }: { label: string; tabs: { id: string; label: string; content: ReactNode }[] }) {
  const [selected, setSelected] = useState(tabs[0]?.id);
  const listRef = useRef<HTMLDivElement>(null);
  const prefix = useId();
  const currentId = tabs.some((tab) => tab.id === selected) ? selected : tabs[0]?.id;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === currentId);
    const forward = (event.key === 'ArrowRight') !== (getComputedStyle(event.currentTarget).direction === 'rtl');
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (forward ? 1 : -1) + tabs.length) % tabs.length;
    setSelected(tabs[next].id);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div>
      {tabs.length > 1 && (
        <div className="school-tabs" role="tablist" aria-label={label} ref={listRef} onKeyDown={handleKeyDown}>
          {tabs.map((tab) => (
            <button key={tab.id} type="button" role="tab" id={`${prefix}-tab-${tab.id}`} aria-controls={`${prefix}-panel-${tab.id}`} aria-selected={tab.id === currentId} tabIndex={tab.id === currentId ? 0 : -1} onClick={() => setSelected(tab.id)}>
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {tabs.map((tab) => (
        <div key={tab.id} {...(tabs.length > 1 ? { role: 'tabpanel', id: `${prefix}-panel-${tab.id}`, 'aria-labelledby': `${prefix}-tab-${tab.id}` } : {})} hidden={tab.id !== currentId}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}
