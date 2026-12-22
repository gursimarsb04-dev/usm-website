// Checks shared by the dashboard create and update routes.
import { portalDb } from './portal';
import { str } from './portal-api';
import { validateSpec } from './dashboard-spec';
import { DASHBOARD_AUDIENCES } from './dashboard-slug';

export async function knownMetricKeys(): Promise<string[]> {
  const { data } = await portalDb().from('metric_definitions').select('key').eq('status', 'approved');
  return (data ?? []).map((d: { key: string }) => d.key);
}

/** Shared body checks for create and update. */
export async function cleanDashboard(body: Record<string, any>): Promise<{ error: string } | { row: { title: string; description: string | null; audience: string; spec: unknown } }> {
  const v = validateSpec(body.spec, await knownMetricKeys());
  if (!v.ok) return { error: v.errors.join('; ') };
  const audience = String(body.audience ?? 'staff');
  if (!DASHBOARD_AUDIENCES.some((a) => a.key === audience)) return { error: 'Unknown audience' };
  return {
    row: {
      title: v.spec.title,
      description: str(body.description, 500) || v.spec.description || null,
      audience,
      spec: v.spec,
    },
  };
}

