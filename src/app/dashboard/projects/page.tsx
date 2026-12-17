import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import DataNotice from '@/components/dashboard/DataNotice';
import KanbanBoard from '@/components/dashboard/KanbanBoard';
import PageHeader from '@/components/dashboard/PageHeader';
import {
  TASK_STATUSES,
  daysUntil,
  dashboardDb,
  fmtDate,
  loadOwnerNames,
  loadTasks,
  okContext,
  safe,
} from '@/lib/dashboard';

export default async function ProjectsPage() {
  const ctx = await okContext();
  if (!ctx) return null;

  const tasks = await loadTasks(ctx);
  const grantIds = Array.from(new Set(tasks.data.map((t) => t.linked_grant_id).filter(Boolean))) as string[];
  const eventIds = Array.from(new Set(tasks.data.map((t) => t.linked_event_id).filter(Boolean))) as string[];

  const [owners, grants, events] = await Promise.all([
    loadOwnerNames(tasks.data.map(t => t.owner_id)),
    grantIds.length
      ? safe<{ id: string; title: string | null; funder: string | null }>(
          dashboardDb().from('grants').select('id, title, funder').in('id', grantIds)
        )
      : Promise.resolve({ data: [], error: null }),
    eventIds.length
      ? safe<{ id: string; title: string }>(dashboardDb().from('events').select('id, title').in('id', eventIds))
      : Promise.resolve({ data: [], error: null }),
  ]);
  const grantName = new Map(grants.data.map(g => [g.id, g.title || g.funder || 'Grant']));
  const eventName = new Map(events.data.map(e => [e.id, e.title]));

  const known = new Set<string>(TASK_STATUSES.map(s => s.key));
  const columns = TASK_STATUSES.map(s => ({
    key: s.key,
    label: s.label,
    cards: tasks.data
      .filter(t => (known.has(t.status ?? '') ? t.status : 'todo') === s.key)
      .map(t => {
        const d = s.key === 'done' ? null : daysUntil(t.due_date);
        return {
          id: t.id,
          title: t.title ?? 'Untitled task',
          href: t.linked_grant_id ? `/dashboard/grants/${t.linked_grant_id}` : undefined,
          meta: [
            t.owner_id ? `Owner: ${owners.get(t.owner_id) ?? '—'}` : 'Unowned',
            `Due: ${fmtDate(t.due_date)}`,
            t.linked_grant_id ? `Grant: ${grantName.get(t.linked_grant_id) ?? '—'}` : null,
            t.linked_event_id ? `Event: ${eventName.get(t.linked_event_id) ?? '—'}` : null,
          ],
          badge: d !== null && d < 0 ? <Badge tone="bad">Overdue</Badge> : undefined,
        };
      }),
  }));

  return (
    <>
      <PageHeader
        eyebrow={ctx.role === 'sevadaar' ? 'My work' : 'Director view'}
        title="Projects"
        description="Tasks by status, with owner, due date and the grant or event they belong to."
      />
      <DataNotice errors={[tasks.error, grants.error, events.error]} what="project" />
      {tasks.data.length === 0 ? (
        <EmptyState
          title="No tasks yet"
          body={
            ctx.role === 'sevadaar'
              ? 'No tasks are assigned to you right now.'
              : 'Tasks will appear here once they are added to Supabase.'
          }
        />
      ) : (
        <KanbanBoard columns={columns} />
      )}
    </>
  );
}
