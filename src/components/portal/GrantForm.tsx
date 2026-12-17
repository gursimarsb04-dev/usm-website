'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GRANT_STAGES, DRAFT_ZERO_CHECKLIST } from '@/lib/ops-constants';

type Grant = {
  id?: string;
  title?: string | null;
  funder?: string | null;
  amount?: number | null;
  deadline?: string | null;
  platform_url?: string | null;
  doc_link?: string | null;
  drive_folder_url?: string | null;
  notes?: string | null;
  stage?: string | null;
  owner_id?: string | null;
  draft_zero_checklist?: { item: string; done?: boolean }[] | null;
};

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30';
const label = 'block text-xs font-semibold uppercase tracking-wider text-teal-soft';

export default function GrantForm({
  grant,
  owners,
  canEditOwner,
}: {
  grant?: Grant | null;
  owners: { id: string; full_name: string | null }[];
  canEditOwner: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [checklist, setChecklist] = useState(() => {
    const existing = Array.isArray(grant?.draft_zero_checklist) ? grant!.draft_zero_checklist! : [];
    const by = new Map(existing.map((c) => [c.item?.toLowerCase?.() ?? '', Boolean(c.done)]));
    return DRAFT_ZERO_CHECKLIST.map((i) => ({
      item: i.label,
      done: by.get(i.label.toLowerCase()) || by.get(i.key) || false,
    }));
  });

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      title: fd.get('title'),
      funder: fd.get('funder'),
      amount: fd.get('amount'),
      deadline: fd.get('deadline'),
      platform_url: fd.get('platform_url'),
      doc_link: fd.get('doc_link'),
      drive_folder_url: fd.get('drive_folder_url'),
      notes: fd.get('notes'),
      stage: fd.get('stage'),
      owner_id: fd.get('owner_id'),
      draft_zero_checklist: checklist,
    };
    const url = grant?.id ? `/api/portal/grants/${grant.id}` : '/api/portal/grants';
    const res = await fetch(url, {
      method: grant?.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setMsg(data.error || 'Save failed');
      return;
    }
    router.push(`/portal/grants/${data.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl border border-teal/10 bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="title">Title</label>
          <input id="title" name="title" required defaultValue={grant?.title ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="funder">Funder</label>
          <input id="funder" name="funder" required defaultValue={grant?.funder ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="amount">Amount</label>
          <input id="amount" name="amount" type="number" step="1" defaultValue={grant?.amount ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="deadline">Deadline</label>
          <input id="deadline" name="deadline" type="date" defaultValue={grant?.deadline ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="stage">Stage</label>
          <select id="stage" name="stage" defaultValue={grant?.stage ?? 'research'} className={input}>
            {GRANT_STAGES.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </div>
        {canEditOwner && (
          <div>
            <label className={label} htmlFor="owner_id">Owner</label>
            <select id="owner_id" name="owner_id" defaultValue={grant?.owner_id ?? ''} className={input}>
              <option value="">Unassigned</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name || o.id.slice(0, 8)}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className={label} htmlFor="platform_url">Application URL</label>
          <input id="platform_url" name="platform_url" defaultValue={grant?.platform_url ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="doc_link">Working doc</label>
          <input id="doc_link" name="doc_link" defaultValue={grant?.doc_link ?? ''} className={input} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="drive_folder_url">Drive folder</label>
          <input id="drive_folder_url" name="drive_folder_url" defaultValue={grant?.drive_folder_url ?? ''} className={input} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={4} defaultValue={grant?.notes ?? ''} className={input} />
        </div>
      </div>

      <fieldset>
        <legend className={label}>Draft Zero checklist</legend>
        <ul className="mt-2 space-y-2">
          {checklist.map((c, i) => (
            <li key={c.item}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={(e) => {
                    const next = [...checklist];
                    next[i] = { ...c, done: e.target.checked };
                    setChecklist(next);
                  }}
                />
                {c.item}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {msg && <p className="text-sm text-red-700" role="alert">{msg}</p>}
      <button
        type="submit"
        disabled={busy}
        className="rounded-full bg-teal px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy ? 'Saving…' : grant?.id ? 'Save grant' : 'Create grant'}
      </button>
    </form>
  );
}
