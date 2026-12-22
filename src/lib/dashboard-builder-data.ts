import { portalDb, safeQuery } from './portal';
import type { MetricOption } from '@/components/portal/DashboardBuilder';

/** Metrics the signed-in person can see, with the dims keys their snapshots carry. */
export async function metricOptions(): Promise<MetricOption[]> {
  const db = portalDb();
  const [defs, snaps] = await Promise.all([
    safeQuery<{ key: string; label: string }>(db.from('metric_definitions').select('key, label').eq('status', 'approved').order('label')),
    safeQuery<{ metric_key: string; dims: Record<string, string> }>(db.from('metric_snapshots').select('metric_key, dims').limit(5000)),
  ]);
  const dims = new Map<string, Set<string>>();
  for (const s of snaps.data) for (const k of Object.keys(s.dims ?? {})) {
    if (!dims.has(s.metric_key)) dims.set(s.metric_key, new Set());
    dims.get(s.metric_key)!.add(k);
  }
  return defs.data.map((d) => ({ key: d.key, label: d.label, dims: Array.from(dims.get(d.key) ?? []).sort() }));
}
