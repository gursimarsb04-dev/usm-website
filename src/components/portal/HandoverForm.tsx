'use client';
import { useState } from 'react';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-teal-soft';

export default function HandoverForm({ people, chapters }: { people: { id: string; name: string; role: string }[]; chapters: { id: string; name: string }[] }) {
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="grid gap-4 rounded-panel border border-teal/10 bg-white p-5 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        setResult(null);
        const fd = new FormData(e.currentTarget);
        if (!confirm('Move this person\'s open work and roles now?')) return;
        const res = await fetch('/api/portal/handover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: fd.get('from'), to: fd.get('to'), ssa_id: fd.get('ssa_id') || null, note: fd.get('note') }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return setErr(data.error || 'Handover failed');
        setResult(`Moved ${data.tasks} task(s), ${data.projects} project(s), ${data.grants} grant(s), ${data.help_requests} help request(s) and ${data.roles} role(s).`);
      }}
    >
      {(['from', 'to'] as const).map((k) => (
        <div key={k}>
          <label className={label} htmlFor={k}>{k === 'from' ? 'From (leaving)' : 'To (taking over)'}</label>
          <select id={k} name={k} required className={input} defaultValue="">
            <option value="" disabled>Choose a person</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role.replace('_', ' ')})</option>)}
          </select>
        </div>
      ))}
      <div>
        <label className={label} htmlFor="ssa_id">Only one chapter's work (optional)</label>
        <select id="ssa_id" name="ssa_id" className={input} defaultValue="">
          <option value="">Everything</option>
          {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="note">Note (optional)</label>
        <input id="note" name="note" maxLength={500} className={input} />
      </div>
      <div className="sm:col-span-2">
        <button className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">Hand over</button>
        {result && <p className="mt-2 text-sm text-emerald-800">{result}</p>}
        {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      </div>
    </form>
  );
}
