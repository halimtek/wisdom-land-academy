'use client';

import Link from 'next/link';
import { BarChart3, Globe2, LockKeyhole, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';
import { fmt } from '@/i18n/locales.mjs';

/** Edit / results / publish / delete for one worksheet or test. */
export default function AssessmentRowActions({ id, title, isPublished, canDelete }: { id: string; title: string; isPublished: boolean; canDelete: boolean }) {
  const { m, path } = useI18n();
  const t = m.admin.assess;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function call(url: string, method: string, body: object) {
    setBusy(true); setError('');
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) setError(data.error ?? m.admin.books.unreachable);
      else router.refresh();
    } catch {
      setError(m.admin.books.unreachable);
    }
    setBusy(false);
  }

  return (
    <div className="as-actions">
      <Link className="al-button al-button-ghost" href={path(`/admin/assessments/${id}/edit`)}><Pencil size={15} aria-hidden="true" />{t.edit}</Link>
      <Link className="al-button al-button-ghost" href={path(`/admin/assessments/${id}/results`)}><BarChart3 size={15} aria-hidden="true" />{t.results}</Link>
      <button type="button" className="al-button al-button-ghost" disabled={busy} onClick={() => void call('/api/admin/assessments/publish', 'POST', { id, isPublished: !isPublished })}>
        {isPublished ? <><LockKeyhole size={15} aria-hidden="true" />{t.unpublish}</> : <><Globe2 size={15} aria-hidden="true" />{t.publish}</>}
      </button>
      {canDelete && (
        <button type="button" className="al-button al-button-ghost as-danger" disabled={busy} onClick={() => { if (window.confirm(fmt(t.confirmDelete, { title }))) void call('/api/admin/assessments', 'DELETE', { id }); }}>
          <Trash2 size={15} aria-hidden="true" />{t.delete}
        </button>
      )}
      {error && <p className="action-feedback error" role="alert">{error}</p>}
    </div>
  );
}
