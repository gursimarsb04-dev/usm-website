'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TASK_STATUSES } from '@/lib/ops-constants';

/** Inline status changer for one task. RLS and the API decide whether the change is allowed. */
export default function TaskStatusSelect({ id, status, title }: { id: string; status: string; title: string }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [err, setErr] = useState<string | null>(null);
  async function change(next: string) {
    const prev = value;
    setValue(next);
    setErr(null);
    const res = await fetch(`/api/portal/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      setValue(prev);
      setErr((await res.json().catch(() => ({}))).error || 'Could not update');
      return;
    }
    router.refresh();
  }
  return (
    <span className="inline-flex items-center gap-2">
      <select
        aria-label={`Status for ${title}`}
        className="rounded-lg border border-teal/20 bg-white px-2 py-1 text-xs"
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {TASK_STATUSES.map((s) => (
          <option key={s.key} value={s.key}>{s.label}</option>
        ))}
      </select>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </span>
  );
}
