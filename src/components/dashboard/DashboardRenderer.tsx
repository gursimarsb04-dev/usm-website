// Draws any DashboardSpec from metric snapshots. Server component; no client JS.
// Each panel shows a trust badge (Verified / Fresh / Stale / Error / No data), when the
// number was computed, a "Data" drawer with the rows and where they came from, and a CSV link.
import Link from 'next/link';
import Badge from './Badge';
import RowActionButton from './RowActionButton';
import { BarList, TrendLine, type Point } from './Chart';
import {
  asOfDate,
  breakdown,
  pickPeriod,
  series,
  totalRow,
  trustOf,
  type DashboardSpec,
  type SnapshotRow,
  type Trust,
  type Widget,
} from '@/lib/dashboard-spec';
import { fmtAsOf, fmtPeriod, fmtValue, type MetricBundle, type MetricDef } from '@/lib/metrics-data';

export type DimLabels = Record<string, Record<string, string>>;

const TRUST: Record<Trust, { tone: 'good' | 'neutral' | 'warn' | 'bad' | 'gold'; text: string }> = {
  verified: { tone: 'good', text: 'Verified' },
  fresh: { tone: 'neutral', text: 'Fresh' },
  stale: { tone: 'warn', text: 'Stale' },
  error: { tone: 'bad', text: 'Error' },
  missing: { tone: 'warn', text: 'No data' },
};

const SPAN: Record<number, string> = { 1: '', 2: 'lg:col-span-2', 3: 'lg:col-span-3', 4: 'lg:col-span-4' };

export default function DashboardRenderer({
  spec,
  bundle,
  dimLabels = {},
  csvBase = '/api/portal/metrics',
  showLineage = true,
  canAct = false,
  now = Date.now(),
}: {
  spec: DashboardSpec;
  bundle: MetricBundle;
  dimLabels?: DimLabels;
  /** null hides CSV links (public pages). */
  csvBase?: string | null;
  showLineage?: boolean;
  /** Show row actions (gap_list fixes). Off on shared and public pages. */
  canAct?: boolean;
  now?: number;
}) {
  if (bundle.error) {
    return <p className="text-sm text-amber-800">Metrics unavailable: {bundle.error}.</p>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {spec.widgets.map((w, i) => (
        <WidgetPanel
          key={`${w.metric}-${i}`}
          w={w}
          def={bundle.defs.get(w.metric)}
          rows={bundle.rows.get(w.metric) ?? []}
          verified={bundle.verified.get(w.metric)}
          dimLabels={dimLabels}
          csvBase={csvBase}
          showLineage={showLineage}
          canAct={canAct}
          now={now}
        />
      ))}
    </div>
  );
}

function label(dimLabels: DimLabels, by: string, v: string) {
  return dimLabels[by]?.[v] ?? v.replace(/_/g, ' ');
}

function WidgetPanel({
  w,
  def,
  rows,
  verified,
  dimLabels,
  csvBase,
  showLineage,
  canAct,
  now,
}: {
  w: Widget;
  def: MetricDef | undefined;
  rows: SnapshotRow[];
  verified: Map<string, number | null> | undefined;
  dimLabels: DimLabels;
  csvBase: string | null;
  showLineage: boolean;
  canAct: boolean;
  now: number;
}) {
  const span = SPAN[w.span ?? (w.type === 'stat' ? 1 : 2)];
  const title = w.title ?? def?.label ?? w.metric;
  if (!def) {
    // Not visible to this person (RLS) or not approved yet: say so, never show a zero.
    return (
      <section className={`rounded-panel border border-dashed border-teal/20 bg-white p-5 ${span}`}>
        <p className="text-xs font-semibold text-teal-soft">{title}</p>
        <p className="mt-2 text-sm text-teal-soft">Not available.</p>
      </section>
    );
  }
  const unit = def.unit;
  const period = pickPeriod(rows, w);
  const head = period ? totalRow(rows, period, w.where) : null;
  const trust = trustOf({ row: head ?? rows[0] ?? null, freshnessHours: def.freshness_hours, verifiedValue: period ? verified?.get(period) : undefined, now });
  const asOfRow = head ?? rows[0];
  const asOf = asOfRow ? asOfDate(asOfRow) : undefined;
  const targetLabel = w.target === undefined ? '' : `${fmtValue(w.target, unit)}${w.target_label ? ` ${w.target_label}` : ''}`;

  let body: React.ReactNode;
  let shown: SnapshotRow[] = [];
  if (!period) {
    body = <p className="text-sm text-teal-soft">No data yet.</p>;
  } else if (w.type === 'stat') {
    shown = head ? [head] : [];
    const v = head?.value ?? null;
    body = (
      <>
        <p className="font-display text-3xl font-bold tabular-nums text-teal">{fmtValue(v, unit)}</p>
        {w.target !== undefined && v !== null && (
          <p className="mt-2"><Badge tone={v < w.target ? 'bad' : 'good'}>{v < w.target ? 'Below' : 'At or above'} {targetLabel}</Badge></p>
        )}
      </>
    );
  } else if (w.type === 'trend') {
    const s = series(rows, w);
    shown = rows.filter((r) => s.some((p) => p.period === r.period) && totalRow(rows, r.period, w.where) === r);
    body = <TrendLine points={s.map((p) => ({ label: fmtPeriod(p.period), value: p.value, display: fmtValue(p.value, unit) }))} target={w.target === undefined ? undefined : { value: w.target, label: targetLabel }} />;
  } else {
    const by = w.by as string;
    let list = breakdown(rows, period, by, w.where);
    if (w.type === 'gap_list') list = list.filter((r) => (r.value ?? 0) > 0);
    if (w.type === 'list') list = [...list].sort((a, b) => label(dimLabels, by, a.dims[by]).localeCompare(label(dimLabels, by, b.dims[by])));
    if (w.type === 'table') list = [...list].sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
    list = list.slice(0, w.limit ?? 12);
    shown = list;
    const pts: (Point & { key: string })[] = list.map((r) => ({ key: r.dims[by], label: label(dimLabels, by, r.dims[by]), value: r.value, display: fmtValue(r.value, unit) }));
    if (!pts.length) body = <p className="text-sm text-teal-soft">{w.type === 'gap_list' ? 'Nothing to fix.' : 'No rows.'}</p>;
    else if (w.type === 'bar') body = <BarList points={pts} />;
    else
      body = (
        <ul className="divide-y divide-teal/10 text-sm">
          {pts.map((p) => (
            <li key={p.key} className="flex items-center justify-between gap-3 py-1.5">
              {w.row_href ? (
                <Link href={w.row_href.replace('{key}', encodeURIComponent(p.key))} className="truncate text-teal hover:underline">{p.label}</Link>
              ) : (
                <span className="truncate">{p.label}</span>
              )}
              {w.type === 'gap_list' ? (
                canAct && w.action ? <RowActionButton action={w.action} id={p.key} /> : null
              ) : (
                <span className="font-semibold tabular-nums">{p.display}</span>
              )}
            </li>
          ))}
        </ul>
      );
  }

  const heading = (
    <div className="flex items-start justify-between gap-2">
      <p className="text-xs font-semibold text-teal-soft">{title}</p>
      <Badge tone={TRUST[trust].tone}>{TRUST[trust].text}</Badge>
    </div>
  );

  return (
    <section className={`flex flex-col rounded-panel border border-teal/10 bg-white p-5 ${span}`}>
      {w.href ? (
        <Link href={w.href} className="hover:text-brand">
          {heading}
        </Link>
      ) : (
        heading
      )}
      <div className="mt-3 flex-1">{body}</div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        {period && <span>{fmtPeriod(period)}</span>}
        {asOf && <span>as of {fmtAsOf(asOf)}</span>}
        {showLineage && typeof asOfRow?.source_ref?.source === 'string' && <span>Source: {asOfRow.source_ref.source}</span>}
        {w.hint && <span>{w.hint}</span>}
        {csvBase && (
          <a href={`${csvBase}/${def.key}/csv`} className="underline hover:text-brand">
            CSV
          </a>
        )}
      </div>
      {showLineage && shown.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-teal-soft hover:text-brand">Data</summary>
          {def.description && <p className="mt-2 text-teal-soft">{def.description}</p>}
          <table className="mt-2 w-full text-left">
            <thead>
              <tr className="text-teal-soft">
                <th className="py-1 pr-2 font-medium">Period</th>
                <th className="py-1 pr-2 font-medium">Group</th>
                <th className="py-1 pr-2 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={`${r.period}-${JSON.stringify(r.dims)}`} className="border-t border-teal/10 align-top">
                  <td className="py-1 pr-2">{fmtPeriod(r.period)}</td>
                  <td className="py-1 pr-2">
                    {Object.entries(r.dims).map(([k, v]) => label(dimLabels, k, v)).join(', ') || 'total'}
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">{fmtValue(r.value, unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 break-words text-teal-soft">
            Source: {def.source_kind === 'sheet' ? 'Google Sheet' : 'database'}
            {shown[0]?.source_ref ? ` · ${lineage(shown[0].source_ref)}` : ''}
          </p>
        </details>
      )}
    </section>
  );
}

/** Short human summary of a snapshot's source_ref (sheet ranges, tables, rules). */
function lineage(ref: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof ref.source === 'string') parts.push(ref.source);
  if (typeof ref.sheet === 'string') parts.push(`sheet "${ref.sheet}"${typeof ref.tab === 'string' ? `, tab "${ref.tab}"` : ''}`);
  if (ref.ranges && typeof ref.ranges === 'object') {
    const r = Object.entries(ref.ranges as Record<string, string>).map(([tab, rows]) => `${tab} ${rows}`);
    if (r.length) parts.push(r.slice(0, 3).join('; ') + (r.length > 3 ? '…' : ''));
  }
  if (typeof ref.table === 'string') parts.push(`table ${ref.table}`);
  if (Array.isArray(ref.tables)) parts.push(`tables ${ref.tables.join(', ')}`);
  if (typeof ref.rule === 'string') parts.push(ref.rule);
  if (typeof ref.error === 'string') parts.push(`last refresh failed: ${ref.error}`);
  return parts.join(' · ') || 'see CSV';
}
