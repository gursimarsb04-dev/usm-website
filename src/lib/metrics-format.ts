// Pure formatting for metric values, periods and CSV (type imports only: shared with tests).
import type { SnapshotRow } from './dashboard-spec';

export function fmtValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === 'usd') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
  }
  if (unit === 'score') return String(Math.round(value));
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

const ET = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
export const fmtAsOf = (iso: string) => `${ET.format(new Date(iso))} ET`;

/** Human label for a period key. */
export function fmtPeriod(p: string): string {
  if (p === 'all') return 'all time';
  if (p === 'next-30d') return 'next 30 days';
  if (p === 'last-90d') return 'last 90 days';
  const term = /^(spring|summer|fall)-(\d{4})$/.exec(p);
  if (term) return `${term[1][0].toUpperCase()}${term[1].slice(1)} ${term[2]}`;
  return p;
}

/** CSV for one metric's rows; dims are flattened into columns. */
export function toCsv(rows: SnapshotRow[]): string {
  const dimKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.dims ?? {})))).sort();
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Neutralise spreadsheet formulas as well as quoting.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = ['metric_key', 'period', ...dimKeys, 'value', 'computed_at'];
  const lines = rows.map((r) =>
    [r.metric_key, r.period, ...dimKeys.map((k) => r.dims?.[k] ?? ''), r.value, r.computed_at].map(esc).join(','),
  );
  return [head.join(','), ...lines].join('\n') + '\n';
}
