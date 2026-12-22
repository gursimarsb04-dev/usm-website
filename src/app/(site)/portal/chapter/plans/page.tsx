import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import PlaybookList, { type Playbook } from '@/components/portal/PlaybookList';
import ProjectsClient from '@/components/portal/ProjectsClient';
import { ViewTabs, WorkBoard, WorkCalendar, WorkList } from '@/components/portal/WorkViews';
import Link from 'next/link';
import { fmtDate } from '@/lib/dashboard';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { isMonth, OPEN, todayET } from '@/lib/work';
import { loadNames, loadWork, titleMap } from '@/lib/work-data';

export const dynamic = 'force-dynamic';

// The chapter's own plans: projects, tasks and the playbooks USM publishes for chapters.
export default async function ChapterPlansPage({ searchParams }: { searchParams: { view?: string; month?: string } }) {
  const ctx = await okPortal(['ssa_leader']);
  if (!ctx?.ssa) redirect('/portal');
  const view = ['board', 'list', 'calendar'].includes(searchParams.view ?? '') ? searchParams.view! : 'list';
  const today = todayET();
  const month = isMonth(searchParams.month) ? searchParams.month : today.slice(0, 7);
  const [work, pbs] = await Promise.all([
    loadWork({ ssaId: ctx.ssa.id }),
    safeQuery<Playbook>(
      portalDb().from('playbooks')
        .select('id, slug, title, description, anchor_label, audience, status, playbook_steps(position, title, offset_days, owner_role)')
        .eq('status', 'published').eq('audience', 'chapter').order('title'),
    ),
  ]);
  const people = await loadNames(work.tasks.map((t) => t.owner_id));
  const projects = titleMap(work.projects);
  const tasks = view === 'calendar' ? work.tasks : work.tasks.filter(OPEN);
  const href = (p: { view?: string; month?: string }) => `/portal/chapter/plans?${new URLSearchParams({ view, ...(view === 'calendar' ? { month } : {}), ...p })}`;

  return (
    <>
      <PageHeader
        eyebrow="Plans"
        title={`${ctx.ssa.name} plans`}
        description="Your chapter's projects and tasks. Start one from a USM playbook and every step comes with a date."
        actions={<ViewTabs view={view} hrefFor={(v) => href({ view: v })} />}
      />
      {view === 'board' && <WorkBoard tasks={tasks} projects={projects} people={people} />}
      {view === 'list' && <WorkList tasks={tasks} projects={projects} people={people} today={today} />}
      {view === 'calendar' && <WorkCalendar tasks={tasks} month={month} today={today} hrefFor={(m) => href({ month: m })} />}

      {work.projects.length > 0 && (
        <Panel title="Projects" className="mt-6">
          <ul className="divide-y divide-teal/10 text-sm">
            {work.projects.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <Link href={`/portal/projects/${p.id}`} className="font-semibold text-teal hover:underline">{p.title}</Link>
                <span className="text-teal-soft">{p.status}{p.due_date ? ` · ${fmtDate(p.due_date)}` : ''}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <h2 className="mt-8 font-display text-xl font-semibold text-teal">Start from a playbook</h2>
      <div className="mt-3">
        <PlaybookList playbooks={pbs.data} fixedSsaId={ctx.ssa.id} />
      </div>
      <ProjectsClient projects={work.projects} canCreateProject={false} userId={ctx.userId} ssaId={ctx.ssa.id} />
    </>
  );
}
