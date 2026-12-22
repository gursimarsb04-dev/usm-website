import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import ProjectsClient from '@/components/portal/ProjectsClient';
import { ViewTabs, WorkBoard, WorkCalendar, WorkList } from '@/components/portal/WorkViews';
import { fmtDate } from '@/lib/dashboard';
import { okPortal } from '@/lib/portal';
import { isMonth, OPEN, todayET } from '@/lib/work';
import { loadNames, loadWork, titleMap } from '@/lib/work-data';

export const dynamic = 'force-dynamic';

type Search = { view?: string; scope?: string; month?: string; done?: string };

export default async function ProjectsPage({ searchParams }: { searchParams: Search }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const view = ['board', 'list', 'calendar'].includes(searchParams.view ?? '') ? searchParams.view! : 'board';
  const scope = searchParams.scope === 'mine' ? 'mine' : 'all';
  const showDone = searchParams.done === '1';
  const today = todayET();
  const month = isMonth(searchParams.month) ? searchParams.month : today.slice(0, 7);

  const work = await loadWork(scope === 'mine' ? { ownerId: ctx.userId } : {});
  const tasks = view === 'calendar' || showDone ? work.tasks : work.tasks.filter(OPEN);
  const people = await loadNames(work.tasks.map((t) => t.owner_id));
  const projects = titleMap(work.projects);
  const href = (patch: Partial<Search>) => {
    const q = new URLSearchParams({ view, scope, ...(showDone ? { done: '1' } : {}), ...(view === 'calendar' ? { month } : {}), ...patch } as Record<string, string>);
    return `/portal/projects?${q}`;
  };

  return (
    <>
      <PageHeader
        eyebrow="Projects"
        title="Projects & tasks"
        description="Every task across USM and the chapters. Start repeatable work from a playbook."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <ViewTabs view={view} hrefFor={(v) => href({ view: v })} />
            <Link href={href({ scope: scope === 'mine' ? 'all' : 'mine' })} className="text-xs font-semibold text-teal underline">
              {scope === 'mine' ? 'Show everyone' : 'Only mine'}
            </Link>
            {view !== 'calendar' && (
              <Link href={href({ done: showDone ? '' : '1' })} className="text-xs font-semibold text-teal underline">
                {showDone ? 'Hide done' : 'Show done'}
              </Link>
            )}
            <Link href="/portal/playbooks" className="rounded-btn bg-teal px-3 py-1.5 text-xs font-semibold text-white">Start a playbook</Link>
          </div>
        }
      />
      {work.error && <p className="mb-4 text-sm text-amber-800">{work.error}</p>}

      {view === 'board' && <WorkBoard tasks={tasks} projects={projects} people={people} />}
      {view === 'list' && <WorkList tasks={tasks} projects={projects} people={people} today={today} />}
      {view === 'calendar' && <WorkCalendar tasks={tasks} month={month} today={today} hrefFor={(m) => href({ month: m })} />}

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold text-teal">Projects</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {work.projects.filter((p) => showDone || (p.status !== 'done' && p.status !== 'cancelled')).map((p) => {
            const ts = work.tasks.filter((t) => t.project_id === p.id);
            const done = ts.filter((t) => t.status === 'done').length;
            return (
              <li key={p.id}>
                <Link href={`/portal/projects/${p.id}`} className="block rounded-panel border border-teal/10 bg-white p-4 hover:border-gold">
                  <p className="font-semibold text-teal-ink">{p.title}</p>
                  <p className="mt-1 text-xs text-teal-soft">
                    {p.status}{p.due_date ? ` · due ${fmtDate(p.due_date)}` : ''}{ts.length ? ` · ${done}/${ts.length} done` : ''}
                  </p>
                  {ts.length > 0 && (
                    <div className="mt-2 h-1.5 rounded-r bg-mist">
                      <div className="h-1.5 rounded-r bg-brand" style={{ width: `${Math.round((done / ts.length) * 100)}%` }} />
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <ProjectsClient projects={work.projects} tasks={[]} canCreateProject={ctx.role === 'director'} userId={ctx.userId} />
    </>
  );
}
