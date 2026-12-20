import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate, fmtMoney, grantTitle } from '@/lib/dashboard';

export default async function GrantsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;
  let q = portalDb().from('grants').select('*').order('deadline', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  const { data, error } = await safeQuery(q);

  return (
    <>
      <PageHeader
        eyebrow="Grants"
        title="Grant pipeline"
        description="Create, assign, and move opportunities through Draft Zero."
        actions={
          ctx.role === 'director' ? (
            <Link href="/portal/grants/new" className="rounded-btn bg-teal px-4 py-2 text-sm font-semibold text-white">
              New grant
            </Link>
          ) : undefined
        }
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <Panel className="mt-6" title={`${data.length} grants`}>
        {!data.length ? (
          <EmptyState
            title="No grants yet"
            body={ctx.role === 'director' ? 'Create the first grant, or import internal Notion data locally.' : 'No grants are assigned to you yet.'}
            actionLabel={ctx.role === 'director' ? 'Create grant' : undefined}
            actionHref={ctx.role === 'director' ? '/portal/grants/new' : undefined}
          />
        ) : (
          <ul className="divide-y divide-teal/10">
            {data.map((g: any) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <Link href={`/portal/grants/${g.id}`} className="font-semibold text-teal hover:underline">
                    {grantTitle(g)}
                  </Link>
                  <p className="text-xs text-teal-soft">
                    {g.funder} · {fmtMoney(g.amount)} · due{' '}
                    {g.deadline ? fmtDate(g.deadline) : g.deadline_raw || '[Director to confirm]'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.is_placeholder && <Badge tone="neutral">placeholder</Badge>}
                  {g.deadline_needs_review && <Badge tone="warn">deadline needs review</Badge>}
                  <Badge tone="gold">{g.stage}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
