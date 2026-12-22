'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

async function post(url: string, body: unknown, method = 'POST') {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

export function DashboardStatusActions({
  id, status, needsApproval, isDirector, isOwner,
}: { id: string; status: string; needsApproval: boolean; isDirector: boolean; isOwner: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [sikhi, setSikhi] = useState(false);
  const run = async (url: string, body: unknown, method?: string, after?: () => void) => {
    setMsg(null);
    const r = await post(url, body, method);
    if (!r.ok) return setMsg(r.data.error || 'Something went wrong');
    if (after) after();
    else router.refresh();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === 'draft' && (isOwner || isDirector) && (
        <a href={`/portal/dashboards/${id}/edit`} className="rounded-btn border border-teal/30 px-3 py-1.5 text-xs font-semibold text-teal">Edit</a>
      )}
      {status === 'draft' && isDirector && !needsApproval && (
        <button onClick={() => run(`/api/portal/dashboards/${id}/publish`, { action: 'publish' })} className="rounded-btn bg-teal px-3 py-1.5 text-xs font-semibold text-white">Publish</button>
      )}
      {status === 'draft' && (needsApproval || !isDirector) && (isOwner || isDirector) && (
        <>
          <label className="flex items-center gap-1 text-xs text-teal-soft">
            <input type="checkbox" checked={sikhi} onChange={(e) => setSikhi(e.target.checked)} /> Includes Gurbani or Sikhi content
          </label>
          <button onClick={() => run(`/api/portal/dashboards/${id}/submit`, { sikhi })} className="rounded-btn bg-teal px-3 py-1.5 text-xs font-semibold text-white">Submit for approval</button>
        </>
      )}
      {status === 'pending' && <a href="/portal/review" className="text-xs font-semibold text-teal underline">Waiting in Review</a>}
      {status === 'published' && isDirector && (
        <button onClick={() => run(`/api/portal/dashboards/${id}/publish`, { action: 'unpublish' })} className="rounded-btn border border-teal/30 px-3 py-1.5 text-xs font-semibold text-teal">Back to draft</button>
      )}
      {status === 'draft' && (isOwner || isDirector) && (
        <button onClick={() => confirm('Delete this draft?') && run(`/api/portal/dashboards/${id}`, {}, 'DELETE', () => router.push('/portal/dashboards'))}
          className="text-xs text-red-700 underline">Delete</button>
      )}
      {msg && <span className="text-xs text-red-700">{msg}</span>}
    </div>
  );
}

export function ShareLinkForm({ dashboardId, metrics }: { dashboardId: string; metrics: { key: string; label: string; publicSafe: boolean }[] }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await post('/api/portal/share-links', {
          dashboard_id: dashboardId, label: fd.get('label'), days: Number(fd.get('days')), metric_keys: fd.getAll('metric'),
        });
        if (!r.ok) return setMsg(r.data.error || 'Could not create the link');
        setMsg(null);
        setUrl(r.data.url);
        router.refresh();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-teal-soft">Who it is for
          <input name="label" required maxLength={120} className="mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm" />
        </label>
        <label className="block text-xs font-semibold text-teal-soft">Expires after
          <select name="days" defaultValue="30" className="mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm">
            {[7, 30, 90, 180].map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className="text-xs font-semibold text-teal-soft">Numbers shown</legend>
        <p className="mb-1 text-xs text-muted">Public numbers are always included. Tick any internal number you mean to share.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {metrics.map((m) => (
            <label key={m.key} className="flex items-center gap-1 text-xs">
              <input type="checkbox" name="metric" value={m.key} defaultChecked={m.publicSafe} disabled={m.publicSafe} /> {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">Create link</button>
      {msg && <span className="ml-3 text-sm text-red-700">{msg}</span>}
      {url && (
        <p className="rounded-xl bg-gold/30 p-3 text-xs">
          Copy it now; it is not shown again: <code className="break-all font-mono">{url}</code>
        </p>
      )}
    </form>
  );
}

export function RevokeLinkButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button onClick={async () => { if (confirm('Turn this link off?')) { await fetch(`/api/portal/share-links?id=${id}`, { method: 'DELETE' }); router.refresh(); } }}
      className="text-xs text-red-700 underline">Revoke</button>
  );
}
