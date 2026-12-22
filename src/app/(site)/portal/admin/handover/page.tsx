import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import ActivityList, { type ActivityRow } from '@/components/portal/ActivityList';
import HandoverForm from '@/components/portal/HandoverForm';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { loadNames } from '@/lib/work-data';

export const dynamic = 'force-dynamic';

export default async function HandoverPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const [people, chapters, log] = await Promise.all([
    safeQuery<{ id: string; full_name: string | null; role: string }>(
      portalDb().from('profiles').select('id, full_name, role').in('role', ['director', 'usm_admin', 'sevadaar', 'ssa_leader']).order('full_name'),
    ),
    safeQuery<{ id: string; name: string }>(portalDb().from('ssas').select('id, name').eq('is_current', true).order('name')),
    safeQuery<ActivityRow>(
      portalDb().from('activity').select('id, verb, summary, created_at, actor_id').eq('verb', 'handover').order('created_at', { ascending: false }).limit(20),
    ),
  ]);
  const names = await loadNames(log.data.map((a) => a.actor_id));
  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Handover"
        description="When someone steps down, move their open tasks, projects, grants, help requests and roles to the next person in one step. Done work stays credited to them."
      />
      <HandoverForm people={people.data.map((p) => ({ id: p.id, name: p.full_name || 'Unnamed', role: p.role }))} chapters={chapters.data} />
      <Panel title="Past handovers" className="mt-6">
        <ActivityList rows={log.data} people={names} />
      </Panel>
    </>
  );
}
