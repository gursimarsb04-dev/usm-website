'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const OPS = [['gt', 'more than'], ['gte', 'at least'], ['lt', 'less than'], ['lte', 'at most'], ['eq', 'exactly'], ['ne', 'not']] as const;

export default function AlertRuleControls({ id, active, op, threshold }: { id: string; active: boolean; op: string; threshold: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/portal/alert-rules/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setMsg(res.ok ? null : data.error || 'Could not save');
    if (res.ok) router.refresh();
  };
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      save({ op: fd.get('op'), threshold: fd.get('threshold') });
    }}>
      <select name="op" defaultValue={op} aria-label="Comparison" className="rounded-lg border border-teal/20 bg-white px-2 py-1 text-xs">
        {OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input name="threshold" defaultValue={threshold} inputMode="decimal" aria-label="Threshold" className="w-20 rounded-lg border border-teal/20 bg-white px-2 py-1 text-xs" />
      <button className="rounded-lg bg-mist px-2 py-1 text-xs font-semibold text-teal">Save</button>
      <button type="button" onClick={() => save({ active: !active })}
        className={`rounded-btn px-3 py-1 text-xs font-semibold ${active ? 'bg-emerald-100 text-emerald-800' : 'bg-teal text-white'}`}>
        {active ? 'On (turn off)' : 'Turn on'}
      </button>
      {msg && <span className="text-xs text-red-700">{msg}</span>}
    </form>
  );
}
