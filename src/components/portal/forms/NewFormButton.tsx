'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function NewFormButton({ fromId, label = 'New form', variant = 'primary' }: { fromId?: string; label?: string; variant?: 'primary' | 'link' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setErr(null);
    const res = await fetch('/api/portal/forms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fromId ? { fromId } : {}),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(data.error || 'Could not create the form');
    router.push(`/portal/forms/${data.id}`);
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={create}
        disabled={busy}
        className={
          variant === 'primary'
            ? 'rounded-full bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60'
            : 'text-xs font-semibold text-teal-soft hover:text-gold-deep disabled:opacity-60'
        }
      >
        {busy ? 'Working…' : label}
      </button>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </span>
  );
}
