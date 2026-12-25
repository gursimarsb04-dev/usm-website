// The numbers on a dashboard as short plain text, for Ask USM. Same values, periods, as-of dates and
// sources the panels show; nothing is worked out here.
import { asOfDate, series, widgetRows, type DashboardSpec, type SnapshotRow } from './dashboard-spec';
import { fmtAsOf, fmtPeriod, fmtValue } from './metrics-format';

type Bundle = { defs: Map<string, { label: string; unit: string }>; rows: Map<string, SnapshotRow[]> };

export function metricsContext(spec: DashboardSpec, bundle: Bundle, labels: Record<string, Record<string, string>> = {}): string {
  const lines: string[] = [];
  for (const w of spec.widgets) {
    const def = bundle.defs.get(w.metric);
    const rows = bundle.rows.get(w.metric) ?? [];
    if (!def) continue;
    const labelOf = (by: string, v: string) => labels[by]?.[v] ?? v.replace(/_/g, ' ');
    const { period, list, head, asOfRow } = widgetRows(rows, w, labelOf);
    if (!period) continue;
    const name = w.title ?? def.label;
    const source = typeof asOfRow?.source_ref?.source === 'string' ? `, source: ${asOfRow.source_ref.source}` : '';
    const tail = `(${fmtPeriod(period)}${asOfRow ? `, as of ${fmtAsOf(asOfDate(asOfRow))}` : ''}${source})`;
    const target = w.target === undefined ? '' : ` [target: at least ${fmtValue(w.target, def.unit)}]`;
    let value: string;
    if (w.type === 'stat') value = head ? fmtValue(head.value, def.unit) : 'no value';
    else if (w.type === 'trend') value = series(rows, w).map((p) => `${fmtPeriod(p.period)} ${fmtValue(p.value, def.unit)}`).join(', ');
    else value = list.map((r) => `${labelOf(w.by!, r.dims[w.by!])}${w.type === 'gap_list' ? '' : ` ${fmtValue(r.value, def.unit)}`}`).join(', ') || 'none';
    lines.push(`- ${name}: ${value}${target} ${tail}`);
  }
  return lines.join('\n');
}
