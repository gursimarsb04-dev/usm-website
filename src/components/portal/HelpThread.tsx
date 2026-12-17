
'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';

export default function HelpThread({
  id,
  status,
  assignedTo,
  owners,
  messages,
  canAssign,
}: {
  id: string;
  status: string;
  assignedTo: string | null;
  owners: { id: string; full_name: string | null }[];
  messages: { id: string; body: string; created_at: string; author_id: string | null }[];
  canAssign: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function reply(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/portal/help-requests/${id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(data.error || 'Failed');
    setBody('');
    router.refresh();
  }

  async function update(patch: Record<string, unknown>) {
    await fetch(`/api/portal/help-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    router.refresh();
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2 rounded-2xl border border-teal/10 bg-white p-5">
        <h2 className="font-display text-lg font-bold text-teal">Thread</h2>
        <ul className="mt-4 space-y-3">
          {messages.map((m) => (
            <li key={m.id} className="rounded-xl bg-mist/60 px-3 py-2 text-sm">
              <p>{m.body}</p>
              <p className="mt-1 text-[11px] text-teal-soft">{new Date(m.created_at).toLocaleString()}</p>
            </li>
          ))}
          {!messages.length && <li className="text-sm text-teal-soft">No replies yet. Send the first response below.</li>}
        </ul>
        <form onSubmit={reply} className="mt-4 space-y-3">
          <label className="block text-xs font-semibold uppercase tracking-wider text-teal-soft" htmlFor="reply">Reply</label>
          <textarea id="reply" required rows={4} value={body} onChange={(e) => setBody(e.target.value)} className={input} />
          {err && <p className="text-sm text-red-700">{err}</p>}
          <button type="submit" disabled={busy} className="rounded-full bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? 'Sending…' : 'Send reply'}
          </button>
        </form>
      </div>
      <aside className="rounded-2xl border border-teal/10 bg-white p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-teal-soft" htmlFor="status">Status</label>
          <select id="status" className={input} value={status} onChange={(e) => update({ status: e.target.value })}>
            {['new', 'in_review', 'in_progress', 'resolved', 'declined'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        {canAssign && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-teal-soft" htmlFor="assignee">Assign</label>
            <select
              id="assignee"
              className={input}
              value={assignedTo || ''}
              onChange={(e) => update({ assigned_to: e.target.value || null })}
            >
              <option value="">Unassigned</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name || o.id.slice(0, 8)}</option>
              ))}
            </select>
          </div>
        )}
      </aside>
    </div>
  );
}
