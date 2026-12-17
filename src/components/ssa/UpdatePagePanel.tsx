'use client';
import { useEffect, useState } from 'react';
import { api, inputCls, primaryBtn } from '@/components/ssa/ui';

type Change = { id: string; notes: string | null; approved: boolean | null; created_at: string };
const statusOf = (a: boolean | null) => (a === null ? 'pending' : a ? 'approved' : 'rejected');

// "Update this page" chat panel. Renders nothing unless the signed-in visitor
// leads THIS chapter (checked via the API so the public page stays cacheable).
// Requests are saved as pending content_changes for USM review; nothing is
// applied to the live page automatically.
export default function UpdatePagePanel({ slug }: { slug: string }) {
  const [eligible, setEligible] = useState(false);
  const [changes, setChanges] = useState<Change[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api<{ leaderOf: string | null; changes: Change[] }>('/api/ssa/page-update-request').then((r) => {
      if (r.ok && r.data.leaderOf === slug) {
        setEligible(true);
        setChanges(r.data.changes);
      }
    });
  }, [slug]);

  if (!eligible) return null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setMsg(null);
    const r = await api<Change>('/api/ssa/page-update-request', {
      method: 'POST',
      body: JSON.stringify({ request: text }),
    });
    setBusy(false);
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    setChanges((prev) => [r.data, ...prev].slice(0, 5));
    setText('');
    setMsg({ kind: 'ok', text: 'Got it. Your request is saved as pending and the USM team will review it before anything changes.' });
  }

  return (
    <section aria-labelledby="update-page-heading" className="rounded-2xl border-2 border-gold bg-white p-6">
      <p className="font-display text-[11px] uppercase tracking-widest text-gold-deep">Chapter leaders only</p>
      <h2 id="update-page-heading" className="mt-1 font-display text-xl font-bold text-teal">Update this page</h2>
      <p className="mt-2 text-sm text-teal-ink/70">Describe what you want changed in plain language. For example: &ldquo;Add Simran as our new treasurer&rdquo; or &ldquo;We now meet Thursdays at 7.&rdquo;</p>
      <form onSubmit={send} className="mt-4 space-y-3">
        <label htmlFor="page-update" className="sr-only">What should change?</label>
        <textarea id="page-update" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="What would you like to change?" />
        <button disabled={busy || !text.trim()} className={primaryBtn}>{busy ? 'Saving…' : 'Send request'}</button>
        {msg && <p role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-teal' : 'text-red-700'}`}>{msg.text}</p>}
      </form>
      {changes.length > 0 && (
        <ul className="mt-5 space-y-2 border-t border-teal/10 pt-4">
          {changes.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 text-sm">
              <span className="text-teal-ink/80">{(c.notes ?? '').length > 90 ? `${(c.notes ?? '').slice(0, 90)}…` : c.notes}</span>
              <span className="shrink-0 rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold capitalize text-teal">{statusOf(c.approved)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
