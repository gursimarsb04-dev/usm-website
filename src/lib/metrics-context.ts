// The numbers on a dashboard as short plain text, for Ask USM. Same values, periods, as-of dates and
// sources the panels show; nothing is worked out here.
import { asOfDate, breakdown, pickPeriod, series, totalRow, type DashboardSpec, type SnapshotRow } from './dashboard-spec';
import { fmtAsOf, fmtPeriod, fmtValue } from './metrics-format';

type Bundle = { defs: Map<string, { label: string; unit: string }>; rows: Map<string, SnapshotRow[]> };

export function metricsContext(spec: DashboardSpec, bundle: Bundle, labels: Record<string, Record<string, string>> = {}): string {
  const lines: string[] = [];
  for (const w of spec.widgets) {
    const def = bundle.defs.get(w.metric);
    const rows = bundle.rows.get(w.metric) ?? [];
    const period = def ? pickPeriod(rows, w) : null;
    if (!def || !period) continue;
    const name = w.title ?? def.label;
    const row = totalRow(rows, period, w.where) ?? rows.find((r) => r.period === period)!;
    const source = typeof row.source_ref?.source === 'string' ? `, source: ${row.source_ref.source}` : '';
    const tail = `(${fmtPeriod(period)}, as of ${fmtAsOf(asOfDate(row))}${source})`;
    const target = w.target === undefined ? '' : ` [target: at least ${fmtValue(w.target, def.unit)}]`;
    let value: string;
    if (w.type === 'stat') value = fmtValue(row.value, def.unit);
    else if (w.type === 'trend') value = series(rows, w).map((p) => `${fmtPeriod(p.period)} ${fmtValue(p.value, def.unit)}`).join(', ');
    else {
      const list = breakdown(rows, period, w.by!, w.where).slice(0, 8);
      value = list.map((r) => `${labels[w.by!]?.[r.dims[w.by!]] ?? r.dims[w.by!].replace(/_/g, ' ')} ${fmtValue(r.value, def.unit)}`).join(', ') || 'none';
    }
    lines.push(`- ${name}: ${value}${target} ${tail}`);
  }
  return lines.join('\n');
}
