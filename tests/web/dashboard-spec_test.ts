// Website unit tests (pure modules only). Run: scripts/web-test.sh
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  breakdown,
  grainOf,
  periodSortKey,
  pickPeriod,
  series,
  totalRow,
  trustOf,
  validateSpec,
  type SnapshotRow,
} from '../../src/lib/dashboard-spec.ts';
import { BUILTIN_DASHBOARDS, OPS_DASHBOARD } from '../../src/lib/dashboards/index.ts';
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

Deno.test('ops dashboard covers every director SQL metric', () => {
  const used = new Set(OPS_DASHBOARD.widgets.map((w) => w.metric));
  for (const m of (manifest as { metrics: { key: string; source_kind: string; audience: string }[] }).metrics) {
    if (m.source_kind === 'sql' && m.audience === 'director') assert(used.has(m.key), `${m.key} not on the ops dashboard`);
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
