import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate, grantTitle } from '@/lib/dashboard';

export default async function MyWorkPage() {
  const ctx = await okPortal(['sevadaar', 'director']);
  if (!ctx) return null;
  const ownerFilter = ctx.role === 'director' ? undefined : ctx.userId;

  let grantsQ = portalDb().from('grants').select('*').order('deadline', { ascending: true, nullsFirst: false });
  let tasksQ = portalDb().from('tasks').select('*').order('due_date', { ascending: true, nullsFirst: false });
  if (ownerFilter) {
    grantsQ = grantsQ.eq('owner_id', ownerFilter);
    tasksQ = tasksQ.eq('owner_id', ownerFilter);
  }
  const [grants, tasks, help] = await Promise.all([
    safeQuery(grantsQ.limit(20)),
    safeQuery(tasksQ.neq('status', 'done').neq('status', 'cancelled').limit(20)),
    safeQuery(
      ownerFilter
        ? portalDb().from('help_requests').select('*, ssas(name)').eq('assigned_to', ownerFilter).neq('status', 'resolved').limit(10)
        : portalDb().from('help_requests').select('*, ssas(name)').neq('status', 'resolved').limit(10)
    ),
  ]);

  return (
    <>
      <PageHeader eyebrow={ctx.role === 'director' ? 'Staff' : 'Sevadaar'} title="My work" description="Assigned grants, tasks, and help requests." />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Panel title="Grants" href="/portal/grants" hrefLabel="All grants →">
          {!grants.data.length ? (
            <EmptyState title="No grants assigned" body="When a director assigns you a grant, it appears here." actionLabel="Browse grants" actionHref="/portal/grants" />
          ) : (
            <ul className="divide-y divide-teal/10">
              {grants.data.map((g: any) => (
                <li key={g.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <Link href={`/portal/grants/${g.id}`} className="font-semibold text-teal hover:underline">{grantTitle(g)}</Link>
                    <p className="text-xs text-teal-soft">Due {fmtDate(g.deadline)}</p>
                  </div>
                  <Badge tone="gold">{g.stage}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Open tasks">
          {!tasks.data.length ? (
            <EmptyState title="No open tasks" body="Create a task from Projects, or wait for an assignment." actionLabel="Projects" actionHref="/portal/projects" />
          ) : (
            <ul className="divide-y divide-teal/10">
              {tasks.data.map((t: any) => (
                <li key={t.id} className="py-3">
                  <p className="font-semibold">{t.title}</p>
                  <p className="text-xs text-teal-soft">{t.status} · due {fmtDate(t.due_date)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Assigned help requests" className="mt-6">
        {!help.data.length ? (
          <EmptyState title="No help requests assigned" body="Directors can assign chapter requests to you from Help." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {help.data.map((h: any) => (
              <li key={h.id} className="flex justify-between gap-3 py-3">
                <div>
                  <Link href={`/portal/help/${h.id}`} className="font-semibold text-teal hover:underline">{h.ssas?.name || 'Chapter'} · {h.category}</Link>
                  <p className="text-sm text-teal-soft line-clamp-2">{h.description}</p>
                </div>
                <Badge>{h.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
