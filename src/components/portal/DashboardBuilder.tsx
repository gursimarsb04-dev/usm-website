'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { GRAINS, validateSpec, WIDGET_TYPES, type DashboardSpec, type Widget } from '@/lib/dashboard-spec';
import { DASHBOARD_AUDIENCES, slugify } from '@/lib/dashboard-slug';

export type MetricOption = { key: string; label: string; dims: string[] };

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const small = 'mt-1 w-full rounded-lg border border-teal/20 bg-white px-2 py-1.5 text-xs';
const label = 'block text-xs font-semibold text-teal-soft';

const TYPE_HELP: Record<string, string> = {
  stat: 'One number',
  trend: 'Change over time',
  bar: 'Compare groups',
  table: 'Groups, lowest first',
  list: 'Groups, A to Z',
  gap_list: 'Things to fix',
};

export default function DashboardBuilder({
  metrics, initial, id, audience: initialAudience = 'staff', slug: initialSlug,
}: { metrics: MetricOption[]; initial?: DashboardSpec; id?: string; audience?: string; slug?: string }) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [audience, setAudience] = useState(initialAudience);
  const [slug, setSlug] = useState(initialSlug ?? '');
  const [widgets, setWidgets] = useState<Widget[]>(initial?.widgets ?? [{ type: 'stat', metric: metrics[0]?.key ?? '' }]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const spec = useMemo(() => {
    const clean = widgets.map((w) => Object.fromEntries(Object.entries(w).filter(([, v]) => v !== '' && v !== undefined)) as Widget);
    return { version: 1 as const, title, description: description || undefined, widgets: clean };
  }, [title, description, widgets]);
  const check = validateSpec(spec, metrics.map((m) => m.key));
  const set = (i: number, patch: Partial<Widget>) => setWidgets((ws) => ws.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const move = (i: number, d: number) => setWidgets((ws) => {
    const out = [...ws];
    const [w] = out.splice(i, 1);
    out.splice(Math.max(0, Math.min(out.length, i + d)), 0, w);
    return out;
  });

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch(id ? `/api/portal/dashboards/${id}` : '/api/portal/dashboards', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spec, audience, description, slug: slug || slugify(title) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(data.error || 'Could not save');
    router.push(`/portal/d/${data.slug}?preview=1`);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="b-title">Title</label>
          <input id="b-title" className={input} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="b-aud">Who it is for</label>
          <select id="b-aud" className={input} value={audience} onChange={(e) => setAudience(e.target.value)}>
            {DASHBOARD_AUDIENCES.map((a) => (
              <option key={a.key} value={a.key}>{a.label}{a.needsApproval ? ' (needs approval)' : ''}</option>
            ))}
          </select>
        </div>
        {!id && (
          <div>
            <label className={label} htmlFor="b-slug">Link name</label>
            <input id="b-slug" className={input} value={slug} placeholder={slugify(title || 'my dashboard')} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </div>
        )}
        <div className={id ? 'sm:col-span-2' : ''}>
          <label className={label} htmlFor="b-desc">Description</label>
          <input id="b-desc" className={input} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </div>

      <ol className="space-y-3">
        {widgets.map((w, i) => {
          const m = metrics.find((x) => x.key === w.metric);
          const needsBy = ['bar', 'table', 'list', 'gap_list'].includes(w.type);
          return (
            <li key={i} className="rounded-panel border border-teal/10 bg-white p-4">
              <div className="grid gap-2 sm:grid-cols-6">
                <div>
                  <label className={label} htmlFor={`w${i}-type`}>Panel</label>
                  <select id={`w${i}-type`} className={small} value={w.type} onChange={(e) => set(i, { type: e.target.value as Widget['type'] })}>
                    {WIDGET_TYPES.map((t) => <option key={t} value={t}>{TYPE_HELP[t]}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={label} htmlFor={`w${i}-metric`}>Number</label>
                  <select id={`w${i}-metric`} className={small} value={w.metric} onChange={(e) => set(i, { metric: e.target.value, by: undefined })}>
                    {metrics.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor={`w${i}-by`}>Split by</label>
                  <select id={`w${i}-by`} className={small} value={w.by ?? ''} onChange={(e) => set(i, { by: e.target.value || undefined })} disabled={!needsBy}>
                    <option value="">{needsBy ? 'Choose' : 'Not used'}</option>
                    {(m?.dims ?? []).map((d) => <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor={`w${i}-grain`}>Period</label>
                  <select id={`w${i}-grain`} className={small} value={w.grain ?? 'any'} onChange={(e) => set(i, { grain: e.target.value === 'any' ? undefined : (e.target.value as Widget['grain']) })}>
                    {GRAINS.map((g) => <option key={g} value={g}>{g === 'any' ? 'Latest' : g.replace('_', ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor={`w${i}-span`}>Width</label>
                  <select id={`w${i}-span`} className={small} value={w.span ?? ''} onChange={(e) => set(i, { span: e.target.value ? (Number(e.target.value) as Widget['span']) : undefined })}>
                    <option value="">Auto</option>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} of 4</option>)}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className={label} htmlFor={`w${i}-title`}>Heading (optional)</label>
                  <input id={`w${i}-title`} className={small} value={w.title ?? ''} placeholder={m?.label} onChange={(e) => set(i, { title: e.target.value || undefined })} />
                </div>
                <div className="flex items-end gap-2 sm:col-span-2">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg bg-mist px-2 py-1.5 text-xs disabled:opacity-40" aria-label="Move up">↑</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === widgets.length - 1} className="rounded-lg bg-mist px-2 py-1.5 text-xs disabled:opacity-40" aria-label="Move down">↓</button>
                  <button type="button" onClick={() => setWidgets((ws) => ws.filter((_, j) => j !== i))} className="rounded-lg bg-mist px-2 py-1.5 text-xs text-red-700">Remove</button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => setWidgets((ws) => [...ws, { type: 'stat', metric: metrics[0]?.key ?? '' }])}
        className="rounded-btn border border-teal/30 px-4 py-2 text-xs font-semibold text-teal">
        Add a panel
      </button>

      {!check.ok && <ul className="rounded-panel bg-amber-50 p-3 text-xs text-amber-900">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div className="flex items-center gap-3">
        <button disabled={busy || !check.ok} onClick={save} className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
          Save draft and preview
        </button>
        {msg && <span className="text-sm text-red-700">{msg}</span>}
      </div>
    </div>
  );
}
