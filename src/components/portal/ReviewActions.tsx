
'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function ReviewActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function act(decision: 'approve' | 'reject' | 'revert') {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/portal/content-changes/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(data.error || 'Failed');
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === 'pending' && (
        <>
          <button type="button" disabled={busy} onClick={() => act('approve')} className="rounded-full bg-teal px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Approve</button>
          <button type="button" disabled={busy} onClick={() => act('reject')} className="rounded-full border border-teal/20 px-3 py-1.5 text-xs font-semibold text-teal disabled:opacity-60">Reject</button>
        </>
      )}
      {status === 'applied' && (
        <button type="button" disabled={busy} onClick={() => act('revert')} className="rounded-full border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-60">Revert</button>
      )}
      {err && <span className="text-xs text-red-700">{err}</span>}
    </div>
  );
}
