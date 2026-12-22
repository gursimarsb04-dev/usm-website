'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-teal-soft';

/** Start a playbook: anchor date, optional chapter (staff) and title. */
export function StartPlaybook({
  id,
  anchorLabel,
  chapters,
  fixedSsaId,
  disabled,
}: {
  id: string;
  anchorLabel: string;
  chapters?: { id: string; name: string }[];
  fixedSsaId?: string;
  disabled?: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (disabled) return <p className="text-xs text-teal-soft">{disabled}</p>;
  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const fd = new FormData(e.currentTarget);
        const res = await fetch(`/api/portal/playbooks/${id}/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ anchor_date: fd.get('anchor_date'), ssa_id: fixedSsaId ?? (fd.get('ssa_id') || null), title: fd.get('title') }),
        });
        const data = await res.json().catch(() => ({}));
        setBusy(false);
        if (!res.ok) return setMsg(data.error || 'Could not start');
        router.push(`/portal/projects/${data.project_id}`);
      }}
    >
      <div>
        <label className={label} htmlFor={`a-${id}`}>{anchorLabel}</label>
        <input id={`a-${id}`} name="anchor_date" type="date" required className={input} />
      </div>
      {!fixedSsaId && chapters && (
        <div>
          <label className={label} htmlFor={`s-${id}`}>Chapter (optional)</label>
          <select id={`s-${id}`} name="ssa_id" className={input} defaultValue="">
            <option value="">USM (no chapter)</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className={label} htmlFor={`t-${id}`}>Project name (optional)</label>
        <input id={`t-${id}`} name="title" maxLength={200} className={input} />
      </div>
      <div className="sm:col-span-3">
        <button disabled={busy} className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
          {busy ? 'Starting…' : 'Start'}
        </button>
        {msg && <span className="ml-3 text-sm text-red-700">{msg}</span>}
      </div>
    </form>
  );
}

export function PlaybookStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  async function set(next: string) {
    const res = await fetch(`/api/portal/playbooks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) return setErr((await res.json().catch(() => ({}))).error || 'Failed');
    router.refresh();
  }
  return (
    <span className="inline-flex gap-2 text-xs">
      {status !== 'published' && <button onClick={() => set('published')} className="font-semibold text-teal underline">Publish</button>}
      {status === 'published' && <button onClick={() => set('draft')} className="font-semibold text-teal underline">Back to draft</button>}
      {status !== 'archived' && <button onClick={() => set('archived')} className="text-teal-soft underline">Archive</button>}
      {err && <span className="text-red-700">{err}</span>}
    </span>
  );
}
