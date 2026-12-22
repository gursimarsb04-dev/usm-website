import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import ActivityList, { type ActivityRow } from '@/components/portal/ActivityList';
import ProjectsClient from '@/components/portal/ProjectsClient';
import TaskList from '@/components/portal/TaskList';
import { fmtDate } from '@/lib/dashboard';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { todayET } from '@/lib/work';
import { loadNames, loadWork } from '@/lib/work-data';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director', 'sevadaar', 'ssa_leader']);
  if (!ctx) redirect('/portal');
  const work = await loadWork({ projectId: params.id });
  const project = work.projects[0];
  if (!project) notFound();

  const taskIds = work.tasks.map((t) => t.id);
  const activity = await safeQuery<ActivityRow>(
    portalDb().from('activity').select('id, verb, summary, created_at, actor_id')
      .in('subject_id', [project.id, ...taskIds]).order('created_at', { ascending: false }).limit(50),
  );
  const people = await loadNames([...work.tasks.map((t) => t.owner_id), project.owner_id, ...activity.data.map((a) => a.actor_id)]);
  const done = work.tasks.filter((t) => t.status === 'done').length;
  const back = ctx.role === 'ssa_leader' ? '/portal/chapter/plans' : '/portal/projects';

  return (
    <>
      <PageHeader
        eyebrow="Project"
        title={project.title}
        description={project.description ?? undefined}
        actions={<Link href={back} className="text-xs font-semibold text-teal underline">All projects</Link>}
      />
      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-teal-soft">
        <Badge tone={project.status === 'active' ? 'good' : 'neutral'}>{project.status}</Badge>
        {project.due_date && <span>Due {fmtDate(project.due_date)}</span>}
        {project.anchor_date && <span>Anchor date {fmtDate(project.anchor_date)}</span>}
        {project.owner_id && people[project.owner_id] && <span>Owner {people[project.owner_id]}</span>}
        <span>{done} of {work.tasks.length} tasks done</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Tasks" className="lg:col-span-2">
          <TaskList tasks={work.tasks} people={people} today={todayET()} empty="No tasks yet." />
        </Panel>
        <Panel title="Activity">
          <ActivityList rows={activity.data} people={people} />
        </Panel>
      </div>
      <ProjectsClient
        projects={[{ id: project.id, title: project.title }]}
        canCreateProject={false}
        userId={ctx.userId}
        ssaId={project.ssa_id ?? undefined}
        defaultProjectId={project.id}
      />
    </>
  );
}
