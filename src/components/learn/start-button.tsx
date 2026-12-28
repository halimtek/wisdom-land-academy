'use client';

import { Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/i18n/client';

/** Starts or continues an attempt, then opens it. */
export function StartButton({ assessmentId, label, wide = false }: { assessmentId: string; label: string; wide?: boolean }) {
  const { m, path } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function start() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/learn/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assessmentId }) });
      const data = await response.json().catch(() => ({})) as { attemptId?: string; error?: string };
      if (data.attemptId && (response.ok || response.status === 409)) { router.push(path(`/learn/${assessmentId}/attempt/${data.attemptId}`)); return; }
      setError(data.error ?? m.reading.somethingWrong);
    } catch {
      setError(m.reading.unreachable);
    }
    setBusy(false);
  }
  return (
    <div className="lr-start">
      <button type="button" className={`wla-button wla-button-gold wla-button-large${wide ? ' lr-wide' : ''}`} disabled={busy} onClick={() => void start()}>
        <Play size={20} aria-hidden="true" />{busy ? m.common.pleaseWait : label}
      </button>
      {error && <p className="wr-error" role="alert">{error}</p>}
    </div>
  );
}
