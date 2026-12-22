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
  try {
    const { data } = await portalDb().from('ssas').select('id, name').limit(1000);
    for (const r of (data ?? []) as { id: string; name: string }[]) ssa[r.id] = r.name;
  } catch {
    // Fall back to ids.
  }
  return {
    ssa_id: ssa,
    stage: Object.fromEntries(GRANT_STAGES.map((s) => [s.key, s.label])),
    form: FORMS,
  };
}
