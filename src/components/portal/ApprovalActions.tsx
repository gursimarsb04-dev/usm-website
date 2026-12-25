'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Action = 'approve' | 'reject' | 'revert' | 'sikhi_signoff' | 'mark_live';

// Buttons for one row of the unified approvals queue. The server (RPCs in migration 021) decides who may
// do what; these only hide buttons that can't apply to the row's state.
export default function ApprovalActions({
  id,
  kind,
  status,
  isDirector,
  needsSignoff,
  canMarkLive = false,
}: {
  id: string;
  kind: string;
  status: string;
  isDirector: boolean;
  needsSignoff: boolean;
  /** An approved Slack website update that someone still has to put on the site by hand. */
  canMarkLive?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function act(action: Action) {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/portal/approvals/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(data.error || 'Failed');
    router.refresh();
  }

  const btn = 'rounded-btn px-3 py-1.5 text-xs font-semibold disabled:opacity-60';
  const waiting = status === 'pending' || (status === 'approved' && kind === 'staged_update');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {needsSignoff && waiting && (
        <button type="button" disabled={busy} onClick={() => act('sikhi_signoff')} className={`${btn} border border-gold bg-gold/30 text-teal-ink`}>
          Sikhi sign-off
        </button>
      )}
      {isDirector && status === 'pending' && (
        <>
          <button type="button" disabled={busy || needsSignoff} title={needsSignoff ? 'Needs Sikhi review sign-off first' : undefined} onClick={() => act('approve')} className={`${btn} bg-teal text-white`}>
            Approve
          </button>
          <button type="button" disabled={busy} onClick={() => act('reject')} className={`${btn} border border-teal/20 text-teal`}>
            Reject
          </button>
        </>
      )}
      {isDirector && canMarkLive && (
        <button type="button" disabled={busy || needsSignoff} title={needsSignoff ? 'Needs Sikhi review sign-off first' : undefined} onClick={() => act('mark_live')} className={`${btn} bg-teal text-white`}>
          Mark as live
        </button>
      )}
      {isDirector && status === 'applied' && kind !== 'staged_update' && kind !== 'content_post' && (
        <button type="button" disabled={busy} onClick={() => act('revert')} className={`${btn} border border-amber-500/40 text-amber-800`}>
          Revert
        </button>
      )}
      {err && <span className="text-xs text-red-700">{err}</span>}
    </div>
  );
}
