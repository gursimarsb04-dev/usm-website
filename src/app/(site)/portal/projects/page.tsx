
import PageHeader from '@/components/dashboard/PageHeader';
import ProjectsClient from '@/components/portal/ProjectsClient';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export default async function ProjectsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;
  let pq = portalDb().from('projects').select('*').order('due_date', { ascending: true, nullsFirst: false });
  let tq = portalDb().from('tasks').select('*').order('due_date', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') {
    pq = pq.eq('owner_id', ctx.userId);
    tq = tq.eq('owner_id', ctx.userId);
  }
  const [projects, tasks] = await Promise.all([safeQuery(pq), safeQuery(tq)]);
  return (
    <>
      <PageHeader eyebrow="Projects" title="Projects & tasks" description="Create work, assign owners, and track due dates." />
      <ProjectsClient
        projects={projects.data}
        tasks={tasks.data}
        canCreateProject={ctx.role === 'director'}
        userId={ctx.userId}
      />
    </>
  );
}
