import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import ActionLink from '@/components/portal/ActionLink';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';

export default async function InboxPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) {
    return <EmptyState title="Directors only" body="Sevadaars use My work. Leaders use the chapter home." actionLabel="My work" actionHref="/portal/my-work" />;
  }

  const [changes, help, grants, tasks] = await Promise.all([
    safeQuery(portalDb().from('v_inbox_pending_changes').select('*').limit(20)),
    safeQuery(portalDb().from('v_inbox_new_help').select('*').limit(20)),
    safeQuery(portalDb().from('v_grants_due_14d').select('*').limit(20)),
    safeQuery(portalDb().from('v_tasks_overdue').select('*').limit(20)),
  ]);

  const queues = [
    { key: 'approvals', title: `Needs approval (${changes.data.length})`, error: changes.error, empty: 'No pending changes.', rows: changes.data.map((c: any) => ({
      id: c.id,
      label: `${c.table_name}.${c.field_name} · ${c.source || 'human'}`,
      meta: c.notes || fmtDate(c.created_at),
      href: `/portal/review?focus=${c.id}`,
      action: 'Review',
    })) },
    { key: 'help', title: `New help requests (${help.data.length})`, error: help.error, empty: 'No new help requests.', rows: help.data.map((h: any) => ({
      id: h.id,
      label: `${h.chapter_name || 'Chapter'} · ${h.category}`,
      meta: (h.description || '').slice(0, 120),
      href: `/portal/help/${h.id}`,
      action: 'Open',
    })) },
    { key: 'grants', title: `Grants due in 14 days (${grants.data.length})`, error: grants.error, empty: 'No grants due in the next two weeks.', rows: grants.data.map((g: any) => ({
      id: g.id,
      label: `${g.title} · ${g.stage}`,
      meta: `Due ${fmtDate(g.deadline)} · ${g.days_left} days`,
      href: `/portal/grants/${g.id}`,
      action: 'Open',
    })) },
    { key: 'tasks', title: `Overdue tasks (${tasks.data.length})`, error: tasks.error, empty: 'No overdue tasks.', rows: tasks.data.map((t: any) => ({
      id: t.id,
      label: t.title,
      meta: `Due ${fmtDate(t.due_date)} · ${t.days_overdue} days late`,
      href: `/portal/projects`,
      action: 'Open',
    })) },
  ];

  return (
    <>
      <PageHeader eyebrow="Director" title="Inbox" description="Things waiting on you — approvals, help, deadlines, and overdue work." />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {queues.map((q) => (
          <div key={q.key} className="rounded-panel border border-teal/10 bg-white px-4 py-3">
            <p className="font-display text-sm font-bold text-teal">{q.title}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-6">
        {queues.map((q) => (
          <Panel key={q.key} title={q.title}>
            {q.error && <p className="mb-3 text-sm text-amber-800">Could not load this queue: {q.error}</p>}
            {!q.rows.length ? (
              <EmptyState title={q.empty} body="When something needs you, it will show up here." />
            ) : (
              <ul className="divide-y divide-teal/10">
                {q.rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-teal-ink">{r.label}</p>
                      <p className="text-sm text-teal-soft truncate">{r.meta}</p>
                    </div>
                    <ActionLink href={r.href}>{r.action}</ActionLink>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ))}
      </div>
      <p className="mt-6 text-sm text-teal-soft">
        Tip: use <Link className="underline" href="/portal/review">Review</Link> for diffs, and <Link className="underline" href="/portal/grants/new">create a grant</Link> when a new opportunity lands.
      </p>
    </>
  );
}
