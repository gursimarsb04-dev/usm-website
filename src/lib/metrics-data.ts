// Reads metric definitions, snapshots and verifications for the dashboard renderer.
// Always pass the signed-in user's client (portalDb()): RLS decides which metrics and
// which chapter rows a person sees. Nothing here counts rows itself; numbers come
// from metric_snapshots, refreshed by refresh_sql_metric_snapshots() and usm-metrics.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SnapshotRow } from './dashboard-spec';

export type MetricDef = {
  key: string;
  label: string;
  description: string | null;
  unit: string;
  source_kind: 'sql' | 'sheet';
  audience: string;
  public_safe: boolean;
  freshness_hours: number;
};

export type MetricBundle = {
  defs: Map<string, MetricDef>;
  rows: Map<string, SnapshotRow[]>;
  /** metric_key -> period -> verified value */
  verified: Map<string, Map<string, number | null>>;
  error: string | null;
};

/**
 * Snapshots for these metric keys. RLS scopes signed-in readers to their own org; a service-role
 * caller (the share page) must pass `orgId` so another org's numbers never mix in.
 */
export async function loadMetrics(db: SupabaseClient, keys: string[], orgId?: string): Promise<MetricBundle> {
  const uniq = Array.from(new Set(keys));
  const out: MetricBundle = { defs: new Map(), rows: new Map(), verified: new Map(), error: null };
  if (!uniq.length) return out;
  try {
    const org = (q: any) => (orgId ? q.eq('org_id', orgId) : q);
    const [defs, snaps, vers] = await Promise.all([
      org(db.from('metric_definitions')
        .select('key, label, description, unit, source_kind, audience, public_safe, freshness_hours')
        .in('key', uniq).eq('status', 'approved')),
      org(db.from('metric_snapshots')
        .select('metric_key, period, dims, value, computed_at, source_ref')
        .in('metric_key', uniq)).limit(5000),
      org(db.from('metric_verifications').select('metric_key, period, value').in('metric_key', uniq)),
    ]);
    if (defs.error || snaps.error) {
      out.error = (defs.error ?? snaps.error)?.message ?? 'metrics unavailable';
      return out;
    }
    for (const d of (defs.data ?? []) as MetricDef[]) out.defs.set(d.key, d);
    for (const r of (snaps.data ?? []) as SnapshotRow[]) {
      const v = r.value === null ? null : Number(r.value);
      const list = out.rows.get(r.metric_key) ?? [];
      list.push({ ...r, value: v, dims: r.dims ?? {} });
      out.rows.set(r.metric_key, list);
    }
    // Verifications are staff-only; a chapter leader simply gets none.
    for (const v of (vers.data ?? []) as { metric_key: string; period: string; value: number | null }[]) {
      const m = out.verified.get(v.metric_key) ?? new Map();
      m.set(v.period, v.value === null ? null : Number(v.value));
      out.verified.set(v.metric_key, m);
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : 'metrics unavailable';
  }
  return out;
}

export { fmtAsOf, fmtPeriod, fmtValue, toCsv } from './metrics-format';
