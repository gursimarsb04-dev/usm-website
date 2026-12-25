// Dashboard specs: every dashboard is data. A widget names a metric_key (never SQL),
// which period to show and how to break it down. One renderer draws them all
// (src/components/dashboard/DashboardRenderer.tsx). Built-in specs live in
// src/lib/dashboards/; custom and agent-built ones are rows in public.dashboards.
//
// Hand-rolled validator on purpose: no runtime dependency, and the same checks
// can be mirrored in the Edge Functions (Deno) later.

/** Inline fixes a gap_list row can offer. Each maps to an existing portal API. */
export const ROW_ACTIONS = ['assign_grant_to_me'] as const;
export type RowAction = (typeof ROW_ACTIONS)[number];

export const WIDGET_TYPES = ['stat', 'trend', 'bar', 'table', 'list', 'gap_list'] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** Period grains the snapshots use. "latest" picks the newest period of that grain. */
export const GRAINS = ['any', 'month', 'term', 'school_year', 'calendar_year'] as const;
export type Grain = (typeof GRAINS)[number];

export type Widget = {
  type: WidgetType;
  metric: string;
  title?: string;
  hint?: string;
  /** A period label ("2025-26", "spring-2026", "next-30d", "2026-05") or "latest" (default). */
  period?: string;
  grain?: Grain;
  /** Break the value down by this dims key (bar, table, list, gap_list). */
  by?: string;
  /** Only rows whose dims match these values. */
  where?: Record<string, string>;
  /** trend: how many periods to show. bar/list/table/gap_list: how many rows. */
  limit?: number;
  href?: string;
  /** gap_list/list/table: link each row; "{key}" becomes that row's `by` value, e.g. "/portal/grants/{key}". */
  row_href?: string;
  /** gap_list: an inline fix per row for people allowed to act (see ROW_ACTIONS). */
  action?: RowAction;
  /** stat/trend: a line the number should stay above, in the metric's own unit (e.g. 5 for 5%). */
  target?: number;
  target_label?: string;
  /** Columns out of 4 on wide screens. */
  span?: 1 | 2 | 3 | 4;
};

export type DashboardSpec = {
  version: 1;
  title: string;
  description?: string;
  widgets: Widget[];
};

export type SpecResult = { ok: true; spec: DashboardSpec } | { ok: false; errors: string[] };

const KEY = /^[a-z0-9_]+$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export function validateSpec(input: unknown, knownMetrics?: Iterable<string>): SpecResult {
  const errors: string[] = [];
  const known = knownMetrics ? new Set(knownMetrics) : null;
  if (!isObj(input)) return { ok: false, errors: ['spec must be an object'] };
  if (input.version !== 1) errors.push('version must be 1');
  if (!str(input.title, 120)) errors.push('title is required (max 120 characters)');
  if (input.description !== undefined && !(typeof input.description === 'string' && input.description.length <= 500)) {
    errors.push('description must be text (max 500 characters)');
  }
  if (!Array.isArray(input.widgets) || input.widgets.length === 0) errors.push('widgets must be a non-empty list');
  else if (input.widgets.length > 40) errors.push('at most 40 widgets');

  const widgets: Widget[] = [];
  (Array.isArray(input.widgets) ? input.widgets : []).forEach((w, i) => {
    const at = `widgets[${i}]`;
    if (!isObj(w)) return errors.push(`${at} must be an object`);
    if (!WIDGET_TYPES.includes(w.type as WidgetType)) errors.push(`${at}.type must be one of ${WIDGET_TYPES.join(', ')}`);
    if (typeof w.metric !== 'string' || !KEY.test(w.metric)) errors.push(`${at}.metric must be a metric key`);
    else if (known && !known.has(w.metric)) errors.push(`${at}.metric "${w.metric}" is not a known metric`);
    for (const k of ['title', 'hint', 'period', 'href', 'target_label'] as const) {
      if (w[k] !== undefined && !str(w[k], 200)) errors.push(`${at}.${k} must be short text`);
    }
    if (typeof w.href === 'string' && !w.href.startsWith('/')) errors.push(`${at}.href must be a site path`);
    if (w.row_href !== undefined && !(typeof w.row_href === 'string' && /^\/[A-Za-z0-9/_?=&.-]*(\{key\}[A-Za-z0-9/_?=&.-]*)?$/.test(w.row_href) && w.row_href.length <= 200)) {
      errors.push(`${at}.row_href must be a site path, optionally with {key}`);
    }
    if (w.action !== undefined && !(ROW_ACTIONS as readonly string[]).includes(w.action as string)) {
      errors.push(`${at}.action must be one of ${ROW_ACTIONS.join(', ')}`);
    }
    if (w.action !== undefined && w.type !== 'gap_list') errors.push(`${at}.action only applies to gap_list`);
    if (w.grain !== undefined && !GRAINS.includes(w.grain as Grain)) errors.push(`${at}.grain must be one of ${GRAINS.join(', ')}`);
    if (w.by !== undefined && (typeof w.by !== 'string' || !KEY.test(w.by))) errors.push(`${at}.by must be a dims key`);
    if (w.where !== undefined) {
      if (!isObj(w.where) || Object.entries(w.where).some(([k, v]) => !KEY.test(k) || typeof v !== 'string')) {
        errors.push(`${at}.where must map dims keys to text`);
      }
    }
    if (w.limit !== undefined && !(Number.isInteger(w.limit) && (w.limit as number) >= 1 && (w.limit as number) <= 100)) {
      errors.push(`${at}.limit must be 1-100`);
    }
    if (w.target !== undefined && !(typeof w.target === 'number' && Number.isFinite(w.target))) errors.push(`${at}.target must be a number`);
    if (w.span !== undefined && ![1, 2, 3, 4].includes(w.span as number)) errors.push(`${at}.span must be 1-4`);
    if (['bar', 'table', 'list', 'gap_list'].includes(w.type as string) && w.by === undefined) {
      errors.push(`${at}.by is required for ${String(w.type)}`);
    }
    widgets.push(w as unknown as Widget);
  });

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    spec: {
      version: 1,
      title: (input.title as string).trim(),
      description: input.description as string | undefined,
      widgets,
    },
  };
}

// ── Period helpers (shared by the renderer and the CSV export) ─────────────

export function grainOf(period: string): Grain | 'other' {
  if (/^\d{4}-\d{2}$/.test(period) && Number(period.slice(5)) >= 1 && Number(period.slice(5)) <= 12) {
    // "2026-05" is a month; "2025-26" is a school year (second part = next year's last two digits).
    const y = Number(period.slice(0, 4));
    if (Number(period.slice(5)) === (y + 1) % 100) return 'school_year';
    return 'month';
  }
  if (/^\d{4}-\d{2}$/.test(period)) return 'school_year';
  if (/^(spring|summer|fall)-\d{4}$/.test(period)) return 'term';
  if (/^\d{4}$/.test(period)) return 'calendar_year';
  return 'other';
}

/** Sortable key so "latest" works across grains: months, terms, school and calendar years. */
export function periodSortKey(period: string): string {
  const g = grainOf(period);
  if (g === 'month') return period;
  if (g === 'school_year') return `${Number(period.slice(0, 4)) + 1}-06`;
  if (g === 'calendar_year') return `${period}-12`;
  if (g === 'term') {
    const [season, y] = period.split('-');
    return `${y}-${season === 'spring' ? '05' : season === 'summer' ? '07' : '12'}`;
  }
  return period;
}

export type SnapshotRow = {
  metric_key: string;
  period: string;
  dims: Record<string, string>;
  value: number | null;
  computed_at: string;
  source_ref: Record<string, unknown> | null;
};

const dimsMatch = (dims: Record<string, string>, where?: Record<string, string>) =>
  !where || Object.entries(where).every(([k, v]) => dims?.[k] === v);

/** Periods present for a widget, oldest first. */
export function periodsFor(rows: SnapshotRow[], w: Pick<Widget, 'grain'>): string[] {
  const grain = w.grain ?? 'any';
  const ps = Array.from(new Set(rows.map((r) => r.period))).filter((p) => grain === 'any' || grainOf(p) === grain);
  return ps.sort((a, b) => periodSortKey(a).localeCompare(periodSortKey(b)));
}

export function pickPeriod(rows: SnapshotRow[], w: Pick<Widget, 'period' | 'grain'>): string | null {
  if (w.period && w.period !== 'latest') return rows.some((r) => r.period === w.period) ? w.period : null;
  const ps = periodsFor(rows, w);
  return ps.length ? ps[ps.length - 1] : null;
}

/** The headline row: no breakdown dims beyond `where`. */
export function totalRow(rows: SnapshotRow[], period: string, where?: Record<string, string>): SnapshotRow | null {
  const want = Object.keys(where ?? {}).length;
  return (
    rows.find((r) => r.period === period && Object.keys(r.dims ?? {}).length === want && dimsMatch(r.dims, where)) ?? null
  );
}

/** Rows broken down by `by` for one period, largest first. */
export function breakdown(rows: SnapshotRow[], period: string, by: string, where?: Record<string, string>): SnapshotRow[] {
  return rows
    .filter((r) => r.period === period && r.dims?.[by] !== undefined && dimsMatch(r.dims, where))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
}

/** One headline value per period (for trends). */
export function series(rows: SnapshotRow[], w: Pick<Widget, 'grain' | 'where' | 'limit'>): { period: string; value: number | null }[] {
  const ps = periodsFor(rows, w);
  const out = ps.map((p) => ({ period: p, value: totalRow(rows, p, w.where)?.value ?? null }));
  return out.slice(-(w.limit ?? 12));
}

/**
 * The rows a widget shows, in the order it shows them. The renderer and Ask USM both use this, so the
 * agent reads exactly what is on screen. `head` is the total (null when there is none).
 */
export function widgetRows(rows: SnapshotRow[], w: Widget, labelOf: (by: string, v: string) => string = (_, v) => v) {
  const period = pickPeriod(rows, w);
  const head = period ? totalRow(rows, period, w.where) : null;
  let list: SnapshotRow[] = [];
  if (period && w.type !== 'stat' && w.type !== 'trend') {
    const by = w.by as string;
    list = breakdown(rows, period, by, w.where);
    if (w.type === 'gap_list') list = list.filter((r) => (r.value ?? 0) > 0);
    if (w.type === 'list') list = [...list].sort((a, b) => labelOf(by, a.dims[by]).localeCompare(labelOf(by, b.dims[by])));
    if (w.type === 'table') list = [...list].sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
    list = list.slice(0, w.limit ?? 12);
  }
  return { period, head, list, asOfRow: head ?? list[0] ?? null };
}

// ── Trust ──────────────────────────────────────────────────────────────────

/**
 * When the number was true. Hand-entered numbers (Google Ad Grants) carry their own as_of date in
 * source_ref; the hourly refresh only re-reads them, so computed_at would make them look current.
 */
export function asOfDate(row: Pick<SnapshotRow, 'computed_at' | 'source_ref'>): string {
  const d = row.source_ref?.as_of;
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : row.computed_at;
}

export type Trust = 'verified' | 'fresh' | 'stale' | 'error' | 'missing';

export function trustOf(opts: {
  row: Pick<SnapshotRow, 'computed_at' | 'value' | 'source_ref'> | null;
  freshnessHours: number;
  verifiedValue?: number | null;
  now?: number;
}): Trust {
  const { row } = opts;
  if (!row) return 'missing';
  if (row.source_ref && 'error' in row.source_ref) return 'error';
  if (opts.verifiedValue !== undefined && opts.verifiedValue === row.value) return 'verified';
  const age = (opts.now ?? Date.now()) - Date.parse(asOfDate(row));
  return age <= opts.freshnessHours * 3_600_000 ? 'fresh' : 'stale';
}
