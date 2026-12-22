import Link from 'next/link';
import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import TaskList from '@/components/portal/TaskList';
import { fmtDate, grantTitle } from '@/lib/dashboard';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { addDays, bucketTasks, todayET } from '@/lib/work';
import { loadWork, titleMap } from '@/lib/work-data';

// My week: everything waiting on the signed-in person, in one place.
export const dynamic = 'force-dynamic';

export default async function MyWeekPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const today = todayET();

  const [work, allProjects, grants, help, approvals, reviewer] = await Promise.all([
    loadWork({ ownerId: ctx.userId }),
    safeQuery<{ id: string; title: string }>(portalDb().from('projects').select('id, title').limit(500)),
    safeQuery(
      portalDb().from('grants').select('id, title, funder, stage, deadline')
        .eq('owner_id', ctx.userId).not('stage', 'in', '(awarded,declined)')
        .not('deadline', 'is', null).lte('deadline', addDays(today, 14)).order('deadline'),
    ),
    safeQuery(
      portalDb().from('help_requests').select('id, category, status, ssas(name)')
        .eq('assigned_to', ctx.userId).neq('status', 'resolved').limit(10),
    ),
    safeQuery<{ id: string; kind: string; status: string; reviewer_role: string; sikhi_signed_off_at: string | null; created_at: string }>(
      portalDb().from('approvals').select('id, kind, status, reviewer_role, sikhi_signed_off_at, created_at')
        .in('status', ['pending', 'approved']).order('created_at').limit(50),
    ),
    safeQuery(portalDb().from('approval_reviewers').select('role').eq('profile_id', ctx.userId)),
  ]);

  const b = bucketTasks(work.tasks, today);
  const projects = titleMap(allProjects.data as any);
  const isSikhiReviewer = reviewer.data.some((r: any) => r.role === 'sikhi');
  const waiting = approvals.data.filter((a) =>
    a.reviewer_role === 'sikhi' && !a.sikhi_signed_off_at
      ? isSikhiReviewer
      : ctx.role === 'director' && a.status === 'pending',
  );

  return (
    <>
      <PageHeader
        eyebrow="My week"
        title={ctx.name ? `${ctx.name.split(' ')[0]}'s week` : 'My week'}
        description="Your tasks, deadlines and the approvals waiting on you."
        actions={<Link href="/portal/projects?scope=mine" className="text-xs font-semibold text-teal underline">All my work</Link>}
      />
      {work.error && <p className="mb-4 text-sm text-amber-800">Some work could not load: {work.error}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={`Overdue (${b.overdue.length})`}>
          <TaskList tasks={b.overdue} projects={projects} today={today} empty="Nothing overdue." />
        </Panel>
        <Panel title={`Due this week (${b.thisWeek.length})`}>
          <TaskList tasks={b.thisWeek} projects={projects} today={today} empty="Nothing due this week." />
        </Panel>
        <Panel title="Waiting on you" href="/portal/review" hrefLabel="Review queue">
          {!waiting.length ? (
            <p className="text-sm text-teal-soft">No approvals waiting on you.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {waiting.slice(0, 8).map((a) => (
                <li key={a.id} className="flex justify-between gap-3">
                  <span className="capitalize">{a.kind.replace(/_/g, ' ')}</span>
                  <span className="text-teal-soft">
                    {a.reviewer_role === 'sikhi' && !a.sikhi_signed_off_at ? <Badge tone="gold">Sikhi review</Badge> : fmtDate(a.created_at)}
                  </span>
                </li>
              ))}
              {waiting.length > 8 && <li className="text-xs text-teal-soft">and {waiting.length - 8} more</li>}
            </ul>
          )}
        </Panel>
        <Panel title="Grant deadlines, next 14 days" href="/portal/grants" hrefLabel="Grants">
          {!grants.data.length ? (
            <p className="text-sm text-teal-soft">None of your grants are due in the next two weeks.</p>
          ) : (
            <ul className="divide-y divide-teal/10 text-sm">
              {grants.data.map((g: any) => (
                <li key={g.id} className="flex justify-between gap-3 py-2">
                  <Link href={`/portal/grants/${g.id}`} className="font-semibold text-teal hover:underline">{grantTitle(g)}</Link>
                  <span className={g.deadline < today ? 'text-red-700' : 'text-teal-soft'}>{fmtDate(g.deadline)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`Next two weeks (${b.next.length})`}>
          <TaskList tasks={b.next} projects={projects} today={today} empty="Nothing scheduled." />
        </Panel>
        <Panel title="Help requests assigned to you" href="/portal/help" hrefLabel="Help">
          {!help.data.length ? (
            <p className="text-sm text-teal-soft">None assigned.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {help.data.map((h: any) => (
                <li key={h.id} className="flex justify-between gap-3">
                  <Link href={`/portal/help/${h.id}`} className="text-teal hover:underline">{h.ssas?.name || 'Chapter'} · {h.category}</Link>
                  <Badge>{h.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {(b.later.length > 0 || b.undated.length > 0) && (
        <Panel title="Later and undated" className="mt-6">
          <TaskList tasks={[...b.later, ...b.undated]} projects={projects} today={today} />
        </Panel>
      )}
    </>
  );
}
