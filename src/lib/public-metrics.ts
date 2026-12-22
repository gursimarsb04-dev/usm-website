// Public numbers for /impact and other public pages: read only from the public_metrics view
// (approved, public_safe metrics; counts under 5 suppressed). Cached with the CMS tag.
import { cmsDb } from './cms';
import { isSupabaseConfigured } from './supabase-config';
import { pickPeriod, totalRow, type Grain, type SnapshotRow } from './dashboard-spec';
import { fmtPeriod, fmtValue } from './metrics-data';

export type PublicStat = { metric: string; value: string; period: string; asOf: string };

const USM_ORG_ID = '00000000-0000-4000-8000-000000000001';

export async function getPublicStats(wanted: { metric: string; grain: Grain }[]): Promise<Map<string, PublicStat>> {
  const out = new Map<string, PublicStat>();
  if (!isSupabaseConfigured() || !wanted.length) return out;
  try {
    const { data, error } = await cmsDb()
      .from('public_metrics')
      .select('metric_key, unit, period, dims, value, suppressed, computed_at')
      .eq('org_id', USM_ORG_ID) // this site shows USM's numbers only (028 adds org_id to the view)
      .in('metric_key', wanted.map((w) => w.metric));
    if (error || !data) return out;
    for (const w of wanted) {
      const rows = (data as (SnapshotRow & { unit: string; suppressed: boolean })[])
        .filter((r) => r.metric_key === w.metric && !r.suppressed && r.value !== null)
        .map((r) => ({ ...r, value: Number(r.value), dims: r.dims ?? {}, source_ref: null }));
      const period = pickPeriod(rows, { grain: w.grain });
      const row = period ? (totalRow(rows, period) as (typeof rows)[number] | null) : null;
      if (!row || row.value === null) continue;
      out.set(w.metric, {
        metric: w.metric,
        value: fmtValue(row.value, row.unit),
        period: fmtPeriod(row.period),
        asOf: new Date(row.computed_at).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' }),
      });
    }
  } catch {
    // Public pages fall back to their written copy.
  }
  return out;
}
