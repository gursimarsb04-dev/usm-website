// Website unit tests (pure modules only). Run: scripts/web-test.sh
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  asOfDate,
  breakdown,
  grainOf,
  periodSortKey,
  pickPeriod,
  series,
  totalRow,
  trustOf,
  validateSpec,
  widgetRows,
  type SnapshotRow,
} from '../../src/lib/dashboard-spec.ts';
import { BUILTIN_DASHBOARDS, MARKETING_DASHBOARD, OPS_DASHBOARD } from '../../src/lib/dashboards/index.ts';
import { metricsContext } from '../../src/lib/metrics-context.ts';
import { fmtAsOf, fmtPeriod, fmtValue } from '../../src/lib/metrics-format.ts';
import manifest from '../../metrics/manifest.json' with { type: 'json' };

const KNOWN = (manifest as { metrics: { key: string }[] }).metrics.map((m) => m.key);

Deno.test('built-in dashboards are valid and only use known metrics', () => {
  for (const [name, spec] of Object.entries(BUILTIN_DASHBOARDS)) {
    const r = validateSpec(spec, KNOWN);
    assert(r.ok, `${name}: ${!r.ok ? r.errors.join('; ') : ''}`);
  }
});

Deno.test('validateSpec rejects bad specs with readable errors', () => {
  const r = validateSpec({ version: 2, title: '', widgets: [{ type: 'pie', metric: 'DROP TABLE' }, { type: 'bar', metric: 'grants_by_stage' }] }, KNOWN);
  assert(!r.ok);
  const errs = r.ok ? [] : r.errors.join('\n');
  for (const want of ['version must be 1', 'title is required', 'widgets[0].type', 'widgets[0].metric', 'widgets[1].by is required']) {
    assert(String(errs).includes(want), `missing error: ${want}`);
  }
  assert(!validateSpec({ version: 1, title: 'x', widgets: [{ type: 'stat', metric: 'nope' }] }, KNOWN).ok, 'unknown metric');
  assert(!validateSpec({ version: 1, title: 'x', widgets: [{ type: 'stat', metric: 'grants_by_stage', href: 'https://evil.example' }] }).ok, 'external href');
  assert(!validateSpec(null).ok);
});

Deno.test('period grains and ordering', () => {
  assertEquals(grainOf('2025-26'), 'school_year');
  assertEquals(grainOf('2026-05'), 'month');
  assertEquals(grainOf('spring-2026'), 'term');
  assertEquals(grainOf('2026'), 'calendar_year');
  assertEquals(grainOf('next-30d'), 'other');
  const ps = ['fall-2025', 'spring-2026', 'fall-2024'].sort((a, b) => periodSortKey(a).localeCompare(periodSortKey(b)));
  assertEquals(ps, ['fall-2024', 'fall-2025', 'spring-2026']);
});

const row = (period: string, value: number | null, dims: Record<string, string> = {}): SnapshotRow => ({
  metric_key: 'm', period, dims, value, computed_at: '2026-12-01T00:00:00Z', source_ref: null,
});

Deno.test('picking periods, totals, breakdowns and series', () => {
  const rows = [
    row('2024-25', 100), row('2025-26', 140), row('spring-2026', 60), row('2026', 90),
    row('all', 7), row('all', 4, { stage: 'research' }), row('all', 3, { stage: 'submitted' }),
  ];
  assertEquals(pickPeriod(rows, { grain: 'school_year' }), '2025-26');
  assertEquals(pickPeriod(rows, { period: '2024-25' }), '2024-25');
  assertEquals(pickPeriod(rows, { period: '1999-00' }), null);
  assertEquals(totalRow(rows, 'all')?.value, 7);
  assertEquals(breakdown(rows, 'all', 'stage').map((r) => r.dims.stage), ['research', 'submitted']);
  assertEquals(series(rows, { grain: 'school_year' }).map((p) => p.value), [100, 140]);
  // A chapter leader only has their own row: the `where` filter makes it the headline.
  const chapter = [row('last-90d', 85, { ssa_id: 'a' })];
  assertEquals(totalRow(chapter, 'last-90d', { ssa_id: 'a' })?.value, 85);
  assertEquals(totalRow(chapter, 'last-90d'), null);
});

Deno.test('trust badges', () => {
  const now = Date.parse('2026-12-01T05:00:00Z');
  const r = row('all', 5);
  assertEquals(trustOf({ row: null, freshnessHours: 2, now }), 'missing');
  assertEquals(trustOf({ row: r, freshnessHours: 24, now }), 'fresh');
  assertEquals(trustOf({ row: r, freshnessHours: 2, now }), 'stale');
  assertEquals(trustOf({ row: r, freshnessHours: 2, verifiedValue: 5, now }), 'verified');
  assertEquals(trustOf({ row: r, freshnessHours: 2, verifiedValue: 6, now }), 'stale');
  assertEquals(trustOf({ row: { ...r, source_ref: { error: 'boom' } }, freshnessHours: 24, now }), 'error');
});

Deno.test('every director SQL metric is on a built-in dashboard', () => {
  const used = new Set([...OPS_DASHBOARD.widgets, ...MARKETING_DASHBOARD.widgets].map((w) => w.metric));
  for (const m of (manifest as { metrics: { key: string; source_kind: string; audience: string }[] }).metrics) {
    if (m.source_kind === 'sql' && m.audience === 'director') assert(used.has(m.key), `${m.key} not on a built-in dashboard`);
  }
});

import { toCsv } from '../../src/lib/metrics-format.ts';

Deno.test('CSV flattens dims and neutralises formulas', () => {
  const csv = toCsv([
    row('all', 4, { stage: 'research' }),
    { ...row('all', 3, { stage: '=HYPERLINK("x")' }) },
  ]);
  const lines = csv.trim().split('\n');
  assertEquals(lines[0], 'metric_key,period,stage,value,computed_at');
  assertEquals(lines[1], 'm,all,research,4,2026-12-01T00:00:00Z');
  assert(lines[2].includes(`"'=HYPERLINK(""x"")"`), lines[2]);
});

Deno.test('row_href and action are validated', () => {
  const base = { version: 1, title: 'T', widgets: [] as unknown[] };
  const ok = validateSpec({ ...base, widgets: [{ type: 'gap_list', metric: 'gap_grants_no_owner', by: 'grant_id', row_href: '/portal/grants/{key}', action: 'assign_grant_to_me' }] });
  assertEquals(ok.ok, true);
  const bad = validateSpec({ ...base, widgets: [{ type: 'stat', metric: 'x', row_href: 'https://evil.example/{key}', action: 'delete_all' }] });
  assertEquals(bad.ok, false);
  if (!bad.ok) assertEquals(bad.errors.length, 3);
});

Deno.test('built-in ops dashboard includes the gap lists', () => {
  assertEquals(OPS_DASHBOARD.widgets.filter((w) => w.type === 'gap_list').length, 3);
});

Deno.test('hand-entered numbers age from their own as-of date, not the hourly refresh', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const r = { ...row('2026-12', 3.54), computed_at: '2026-12-25T11:07:00Z', source_ref: { as_of: '2026-12-19' } };
  assertEquals(asOfDate(r), '2026-12-19');
  assertEquals(trustOf({ row: r, freshnessHours: 48, now }), 'stale');
  assertEquals(trustOf({ row: r, freshnessHours: 840, now }), 'fresh');
  assertEquals(fmtAsOf('2026-12-19'), 'Dec 19, 2026');
});

Deno.test('percent, cents and months read plainly', () => {
  assertEquals([fmtValue(3.46, 'percent'), fmtValue(19.61, 'usd'), fmtValue(150, 'usd')], ['3.46%', '$19.61', '$150']);
  assertEquals([fmtPeriod('2026-11'), fmtPeriod('2025-26'), fmtPeriod('last-30d')], ['Nov 2026', '2025-26', 'last 30 days']);
});

Deno.test('a widget target must be a number', () => {
  const spec = (target: unknown) => ({ version: 1, title: 'T', widgets: [{ type: 'stat', metric: 'x', target }] });
  assertEquals([validateSpec(spec(5)).ok, validateSpec(spec('5')).ok], [true, false]);
});

Deno.test('page context for Ask USM carries value, period, as-of date, source and target', () => {
  const text = metricsContext(
    { version: 1, title: 'T', widgets: [{ type: 'stat', metric: 'ctr', grain: 'month', title: 'CTR', target: 5 }, { type: 'stat', metric: 'gone' }] },
    {
      defs: new Map([['ctr', { label: 'CTR', unit: 'percent' }]]),
      rows: new Map([['ctr', [{ ...row('2026-12', 3.54), source_ref: { as_of: '2026-12-19', source: 'Audit' } }]]]),
    },
  );
  assertEquals(text, '- CTR: 3.54% [target: at least 5%] (Dec 2026, as of Dec 19, 2026, source: Audit)');
});

Deno.test('Ask USM reads the same rows, in the same order, as the widget shows', () => {
  const rows = ['a', 'b', 'c'].map((k, i) => row('all', i + 1, { k }));
  const w = (type: 'table' | 'bar' | 'stat', extra = {}) => ({ type, metric: 'm', title: type, by: 'k', limit: 2, ...extra });
  assertEquals(widgetRows(rows, w('table')).list.map((r) => r.value), [1, 2], 'a table lists the lowest first');
  const bundle = { defs: new Map([['m', { label: 'M', unit: 'count' }]]), rows: new Map([['m', rows]]) };
  const text = metricsContext({ version: 1, title: 'T', widgets: [w('table'), w('bar'), w('stat', { where: { k: 'zzz' } })] }, bundle);
  assertEquals(text.split('\n').map((l) => l.split(' (')[0]), ['- table: a 1, b 2', '- bar: c 3, b 2', '- stat: no value']);
});
