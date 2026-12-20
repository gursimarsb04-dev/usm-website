'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'archived', label: 'Archived' },
];

export default function SignupStatus({ id, kind, status }: { id: string; kind: 'network' | 'program'; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function change(next: string) {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/portal/signups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, status: next }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(data.error || 'Failed');
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`st-${id}`}>Status</label>
      <select
        id={`st-${id}`}
        value={status}
        disabled={busy}
        onChange={(e) => change(e.target.value)}
        className="rounded-btn border border-rule-warm bg-white px-2.5 py-1.5 text-sm text-ink disabled:opacity-60"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </div>
  );
}
