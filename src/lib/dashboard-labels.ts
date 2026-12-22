// Human labels for metric dims (chapter ids, grant stages, form tables, approval kinds).
import type { DashboardSpec } from './dashboard-spec';
import type { DimLabels } from '@/components/dashboard/DashboardRenderer';
import { GRANT_STAGES } from './ops-constants';
import { portalDb } from './portal';

export const metricKeys = (spec: DashboardSpec) => Array.from(new Set(spec.widgets.map((w) => w.metric)));

const FORMS: Record<string, string> = {
  support_requests: 'Chapter support requests',
  ssa_applications: 'SSA applications',
  network_signups: 'Network signups',
  program_interest: 'Program interest',
  affiliation_requests: 'Affiliation requests',
};

export async function opsDimLabels(): Promise<DimLabels> {
  const ssa: Record<string, string> = {};
  const grant: Record<string, string> = {};
  const event: Record<string, string> = {};
  const db = portalDb();
  const fill = async (out: Record<string, string>, q: PromiseLike<{ data: unknown }>, col: string) => {
    try {
      const { data } = await q;
      for (const r of (data ?? []) as Record<string, string>[]) out[r.id] = r[col];
    } catch {
      // Fall back to ids.
    }
  };
  await Promise.all([
    fill(ssa, db.from('ssas').select('id, name').limit(1000), 'name'),
    fill(grant, db.from('grants').select('id, title').eq('is_example', false).limit(1000), 'title'),
    fill(event, db.from('events').select('id, title').gte('starts_at', new Date(Date.now() - 200 * 86_400_000).toISOString()).limit(1000), 'title'),
  ]);
  return {
    ssa_id: ssa,
    grant_id: grant,
    event_id: event,
    stage: Object.fromEntries(GRANT_STAGES.map((s) => [s.key, s.label])),
    form: FORMS,
  };
}
