'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { RowAction } from '@/lib/dashboard-spec';

// Inline fixes on gap_list rows. Each calls an existing portal API; the server re-checks permission.
const ACTIONS: Record<RowAction, { label: string; run: (id: string) => Promise<Response> }> = {
  assign_grant_to_me: {
    label: 'Assign to me',
    run: (id) => fetch(`/api/portal/grants/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner_id: 'me' }),
    }),
  },
};

export default function RowActionButton({ action, id }: { action: RowAction; id: string }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const a = ACTIONS[action];
  if (state === 'done') return <span className="text-xs text-emerald-800">Done</span>;
  return (
    <button
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy');
        const res = await a.run(id);
        setState(res.ok ? 'done' : 'error');
        if (res.ok) router.refresh();
      }}
      className="shrink-0 rounded-btn bg-mist px-2.5 py-1 text-xs font-semibold text-teal hover:bg-gold/40 disabled:opacity-60"
    >
      {state === 'error' ? 'Not allowed' : a.label}
    </button>
  );
}
