'use client';
import { useEffect, useState } from 'react';
import { HELP_CATEGORIES, HELP_URGENCIES, HELP_STATUS_LABEL } from '@/lib/ssa-help';
import { api, cardCls, inputCls, labelCls, primaryBtn } from '@/components/ssa/ui';

type HelpRequest = { id: string; category: string; description: string; urgency: string; status: string; director_response: string | null; created_at: string };

export default function HelpPage() {
  const [items, setItems] = useState<HelpRequest[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api<HelpRequest[]>('/api/ssa/help-requests').then((r) => (r.ok ? setItems(r.data) : (setItems([]), setMsg({ kind: 'err', text: r.error }))));
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setMsg(null);
    const r = await api<HelpRequest>('/api/ssa/help-requests', {
      method: 'POST',
      body: JSON.stringify({ category: f.get('category'), description: f.get('description'), urgency: f.get('urgency') }),
    });
    setBusy(false);
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    form.reset();
    setItems((prev) => [r.data, ...(prev ?? [])]);
    setMsg({ kind: 'ok', text: 'Request sent. The USM team will pick it up and the status will update below.' });
  }

  const catLabel = (v: string) => HELP_CATEGORIES.find((c) => c.value === v)?.label ?? v;

  return (
    <div className="grid gap-8 lg:grid-cols-5">
      <div className="lg:col-span-2">
        <h1 className="font-display text-3xl font-bold text-teal">Request help</h1>
        <p className="mt-1 text-teal-ink/70">Tell USM what your chapter needs.</p>
        <form onSubmit={submit} className={`${cardCls} mt-6 space-y-4`}>
          <div>
            <label htmlFor="category" className={labelCls}>Category</label>
            <select id="category" name="category" required defaultValue="" className={inputCls}>
              <option value="" disabled>Choose one…</option>
              {HELP_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="description" className={labelCls}>What do you need?</label>
            <textarea id="description" name="description" required rows={5} maxLength={4000} className={inputCls} placeholder="Include dates, numbers, and anything that helps us help you." />
          </div>
          <div>
            <label htmlFor="urgency" className={labelCls}>Urgency</label>
            <select id="urgency" name="urgency" defaultValue="normal" className={inputCls}>
              {HELP_URGENCIES.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
            </select>
          </div>
          <button disabled={busy} className={primaryBtn}>{busy ? 'Sending…' : 'Send request'}</button>
          {msg && <p role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-teal' : 'text-red-700'}`}>{msg.text}</p>}
        </form>
      </div>

      <div className="lg:col-span-3">
        <h2 className="font-display text-xl font-bold text-teal">Your requests</h2>
        {items === null ? (
          <p className="mt-4 text-teal-soft">Loading…</p>
        ) : items.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-teal/20 bg-white/60 p-8 text-center text-teal-ink/70">No requests yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {items.map((r) => (
              <li key={r.id} className={cardCls}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display font-semibold text-teal-ink">{catLabel(r.category)}</span>
                  <span className="rounded-full bg-mist px-3 py-1 text-xs font-semibold text-teal">{HELP_STATUS_LABEL[r.status] ?? r.status}</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm text-teal-ink/80">{r.description}</p>
                {r.director_response && (
                  <div className="mt-3 rounded-xl bg-mist px-4 py-3 text-sm text-teal-ink">
                    <span className="font-semibold text-teal">Reply from USM: </span>{r.director_response}
                  </div>
                )}
                <p className="mt-3 text-xs text-teal-soft">
                  {new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {r.urgency} urgency
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
