'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { matchHeaders, splitHeaderRow, type HeaderRowConfig, type PositionalConfig, type SourceTemplate } from '@/lib/org-setup';

export type ExistingSource = { key: string; kind: 'sheet' | 'notion'; name: string; external_id: string; hint: string | null; config: Record<string, unknown>; active: boolean };

const FIELD_LABEL: Record<string, string> = { ssas: 'number of chapters', ssa_name: 'chapter name' };
const fieldLabel = (f: string) => FIELD_LABEL[f] ?? f.replace(/_/g, ' ');

const input = 'w-full rounded-lg border border-teal/20 bg-white px-2 py-1.5 text-sm';

function initialColumns(cfg: Record<string, unknown> | null): Record<string, string> {
  if (!cfg) return {};
  const cols = (cfg.columns ?? {}) as Record<string, string | string[]>;
  return Object.fromEntries(Object.entries(cols).map(([f, v]) => [f, Array.isArray(v) ? v.join(', ') : v]));
}

export default function SourceSetup({ templates, existing }: { templates: SourceTemplate[]; existing: ExistingSource | null }) {
  const router = useRouter();
  const sheetTemplates = templates.filter((t) => t.kind === 'sheet');
  const [tpl, setTpl] = useState<string>(existing ? '' : sheetTemplates[0]?.key ?? 'notion');
  const template = existing ? null : templates.find((t) => t.key === tpl) ?? null;
  const kind: 'sheet' | 'notion' = existing?.kind ?? (tpl === 'notion' ? 'notion' : 'sheet');
  const cfg = (existing?.config ?? template?.config ?? null) as Record<string, unknown> | null;
  const [cols, setCols] = useState<Record<string, string>>(() => initialColumns(cfg));
  const [headers, setHeaders] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const pickTemplate = (k: string) => {
    setTpl(k);
    setCols(initialColumns((templates.find((t) => t.key === k)?.config ?? null) as Record<string, unknown> | null));
    setMsg(null);
  };

  const check = useMemo(() => {
    if (!cfg || cfg.layout !== 'header_row' || !headers.trim()) return null;
    const live: HeaderRowConfig = { ...(cfg as unknown as HeaderRowConfig), columns: Object.fromEntries(
      Object.entries(cols).map(([f, v]) => [f, v.split(',').map((a) => a.trim()).filter(Boolean)])) };
    return matchHeaders(live, splitHeaderRow(headers));
  }, [cfg, cols, headers]);

  const submit = async (fd: FormData) => {
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/portal/setup/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template: tpl, kind, key: fd.get('key'), name: fd.get('name'), external: fd.get('external'), hint: fd.get('hint'),
        tab_rule: fd.get('tab_rule') || undefined, columns: kind === 'sheet' ? cols : undefined,
      }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setMsg({ ok: false, text: j.error || 'Could not save' });
    setMsg({ ok: true, text: 'Saved. The next sync (daily) reads it; results show on this page.' });
    router.refresh();
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
      {!existing && (
        <fieldset>
          <legend className="mb-1 text-xs font-semibold text-teal-soft">What are you connecting?</legend>
          <div className="flex flex-wrap gap-2">
            {[...sheetTemplates.map((t) => ({ key: t.key, label: `${t.name} (Google Sheet)` })), { key: 'notion', label: 'A Notion database' }].map((o) => (
              <button key={o.key} type="button" onClick={() => pickTemplate(o.key)} aria-pressed={tpl === o.key}
                className={`rounded-btn px-3 py-1.5 text-xs font-semibold ${tpl === o.key ? 'bg-teal text-white' : 'bg-mist text-teal'}`}>{o.label}</button>
            ))}
          </div>
          {template?.hint && <p className="mt-1 text-xs text-muted">Holds: {template.hint}</p>}
        </fieldset>
      )}
      <div key={`f-${tpl}`} className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-teal-soft">Name
          <input name="name" required defaultValue={existing?.name ?? template?.name ?? ''} className={`${input} mt-1`} />
        </label>
        <label className="text-xs text-teal-soft">Key (used by metrics; letters, digits, _)
          <input name="key" required readOnly={!!existing} defaultValue={existing?.key ?? (tpl === 'notion' ? '' : tpl)} pattern="[a-z0-9_]{2,40}" className={`${input} mt-1 ${existing ? 'bg-mist' : ''}`} />
        </label>
        <label className="text-xs text-teal-soft sm:col-span-2">{kind === 'sheet' ? 'Google Sheet link' : 'Notion database link'}
          <input name="external" required defaultValue={existing?.external_id ?? ''} placeholder={kind === 'sheet' ? 'https://docs.google.com/spreadsheets/d/…' : 'https://www.notion.so/…'} className={`${input} mt-1`} />
          <span className="mt-1 block text-[11px] text-muted">{kind === 'sheet' ? 'Share the Sheet with the service account your admin set up (view only).' : 'Share the database with the Notion integration.'}</span>
        </label>
        <label className="text-xs text-teal-soft sm:col-span-2">What is in it (helps the agent find it)
          <input name="hint" defaultValue={existing?.hint ?? template?.hint ?? ''} maxLength={300} className={`${input} mt-1`} />
        </label>
      </div>

      {kind === 'sheet' && cfg && (
        <div key={`c-${tpl}`} className="space-y-3 rounded-xl bg-mist/50 p-3">
          <label className="block text-xs text-teal-soft">Which tabs to read
            <select name="tab_rule" defaultValue={String(cfg.tab_rule ?? 'current_year')} className={`${input} mt-1`}>
              <option value="current_year">Tabs for the current school year</option>
              <option value="latest_year">The newest year&apos;s tab</option>
            </select>
          </label>
          <p className="text-xs font-semibold text-teal-ink">
            {cfg.layout === 'header_row' ? 'Column names in your header row (comma-separated alternatives; case and spacing ignored)' : 'Column letter for each field (this sheet has no header row)'}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.keys(cols).map((f) => {
              const req = cfg.layout === 'header_row' ? (cfg as unknown as HeaderRowConfig).required.includes(f) : (cfg as unknown as PositionalConfig).required_any.includes(f);
              return (
                <label key={f} className="text-xs text-teal-soft">{fieldLabel(f)}{req ? ' *' : ''}
                  <input value={cols[f]} onChange={(e) => setCols({ ...cols, [f]: e.target.value })} className={`${input} mt-1`} />
                </label>
              );
            })}
          </div>
          {cfg.layout === 'header_row' && (
            <div>
              <label className="block text-xs text-teal-soft">Check: paste your header row (copy row 1 from the Sheet)
                <textarea value={headers} onChange={(e) => setHeaders(e.target.value)} rows={2} className={`${input} mt-1 font-mono text-xs`} />
              </label>
              {check && (
                <ul className="mt-2 space-y-0.5 text-xs" aria-live="polite">
                  {check.matches.map((m) => (
                    <li key={m.field} className={m.header ? 'text-teal-ink' : m.required ? 'text-red-700' : 'text-muted'}>
                      {m.header ? '✓' : m.required ? '✗' : '–'} {fieldLabel(m.field)}: {m.header ? `"${m.header}"` : m.required ? 'not found (required)' : 'not found'}
                    </li>
                  ))}
                  {!!check.unused.length && <li className="text-muted">Ignored: {check.unused.join(', ')}</li>}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button disabled={busy} className="rounded-btn bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{existing ? 'Save changes' : 'Connect'}</button>
        {msg && <span className={`text-xs ${msg.ok ? 'text-teal-ink' : 'text-red-700'}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

export function SourceToggle({ sourceKey, active }: { sourceKey: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} className="text-xs font-semibold text-teal underline disabled:opacity-60" onClick={async () => {
      setBusy(true);
      await fetch('/api/portal/setup/sources', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: sourceKey, active: !active }) }).catch(() => null);
      setBusy(false);
      router.refresh();
    }}>{active ? 'Pause' : 'Resume'}</button>
  );
}

export function DraftMetrics({ rows, isUsm }: { rows: { key: string; label: string; source_kind: string; source_key: string | null }[]; isUsm: boolean }) {
  const [done, setDone] = useState<Record<string, string>>({});
  if (!rows.length) return <p className="text-sm text-teal-soft">No draft metrics.</p>;
  return (
    <ul className="divide-y divide-teal/10 text-sm">
      {rows.map((m) => {
        const blocked = m.source_kind === 'sql' && !isUsm;
        return (
          <li key={m.key} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span className="text-teal-ink">{m.label} <span className="text-xs text-muted">({m.source_kind === 'sheet' ? `from ${m.source_key}` : 'from portal data'})</span></span>
            {blocked ? <span className="text-xs text-muted">Counts portal tables that are not per-organization yet</span>
              : done[m.key] ? <span className="text-xs text-teal-soft">{done[m.key]}</span>
              : (
                <button type="button" className="text-xs font-semibold text-teal underline" onClick={async () => {
                  const res = await fetch('/api/portal/approvals', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ kind: 'metric', payload: { key: m.key, patch: { status: 'approved' }, summary: `Turn on metric ${m.label}` } }) }).catch(() => null);
                  const j = res ? await res.json().catch(() => ({})) : {};
                  setDone({ ...done, [m.key]: res?.ok ? 'Waiting in Review' : j.error || 'Could not propose' });
                }}>Propose turning on</button>
              )}
          </li>
        );
      })}
    </ul>
  );
}
