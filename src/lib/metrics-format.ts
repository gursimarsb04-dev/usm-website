// Pure formatting for metric values, periods and CSV (type imports only: shared with tests).
import type { SnapshotRow } from './dashboard-spec';

export function fmtValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === 'usd') {
    const digits = Number.isInteger(value) ? 0 : 2;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }
  if (unit === 'percent') return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}%`;
  if (unit === 'score') return String(Math.round(value));
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

const ET = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
/** A timestamp in New York time, or a plain date ("2026-12-19") as that date everywhere. */
export const fmtAsOf = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? DAY.format(new Date(`${iso}T00:00:00Z`)) : `${ET.format(new Date(iso))} ET`);

/** Human label for a period key. */
export function fmtPeriod(p: string): string {
  if (p === 'all') return 'all time';
  if (p === 'next-30d') return 'next 30 days';
  if (p === 'last-30d') return 'last 30 days';
  if (p === 'last-90d') return 'last 90 days';
  const term = /^(spring|summer|fall)-(\d{4})$/.exec(p);
  if (term) return `${term[1][0].toUpperCase()}${term[1].slice(1)} ${term[2]}`;
  // "2026-11" is a month; "2025-26" is a school year and stays as it is.
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(p);
  if (month && Number(month[2]) !== (Number(month[1]) + 1) % 100) {
    return new Date(`${p}-01T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' });
  }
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
