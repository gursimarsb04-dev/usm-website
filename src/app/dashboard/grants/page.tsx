import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import DataNotice from '@/components/dashboard/DataNotice';
import KanbanBoard from '@/components/dashboard/KanbanBoard';
import PageHeader from '@/components/dashboard/PageHeader';
import {
  GRANT_STAGES,
  dashboardDb,
  daysUntil,
  fmtDate,
  fmtMoney,
  grantTitle,
  loadOwnerNames,
  okContext,
  safe,
  type Grant,
} from '@/lib/dashboard';

export default async function GrantsPage() {
  const ctx = await okContext();
  if (!ctx) return null;

  let q = dashboardDb().from('grants').select('*').order('deadline', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  const grants = await safe<Grant>(q);
  const owners = await loadOwnerNames(grants.data.map(g => g.owner_id));

  const columns = GRANT_STAGES.map(s => ({
    key: s.key,
    label: s.label,
    cards: grants.data
      .filter(g => g.stage === s.key)
      .map(g => {
        const d = daysUntil(g.deadline);
        return {
          id: g.id,
          title: grantTitle(g),
          href: `/dashboard/grants/${g.id}`,
          meta: [
            g.funder && g.title ? g.funder : null,
            fmtMoney(g.amount) !== '—' ? fmtMoney(g.amount) : null,
            g.deadline ? `Deadline ${fmtDate(g.deadline)}` : null,
            g.owner_id ? `Owner: ${owners.get(g.owner_id) ?? '—'}` : null,
          ],
          badge:
            d !== null && d >= 0 && d <= 14 && !['awarded', 'declined', 'submitted'].includes(s.key) ? (
              <Badge tone="warn">{d}d left</Badge>
            ) : undefined,
        };
      }),
  }));

  return (
    <>
      <PageHeader
        eyebrow={ctx.role === 'sevadaar' ? 'My work' : 'Director view'}
        title="Grants"
        description="Pipeline from research through reporting."
      />
      <DataNotice errors={[grants.error]} what="grant" />
      {grants.data.length === 0 ? (
        <EmptyState
          title="No grants yet"
          body={
            ctx.role === 'sevadaar'
              ? 'No grants are assigned to you right now.'
              : 'Grants will appear here once they are added to Supabase.'
          }
        />
      ) : (
        <KanbanBoard columns={columns} />
      )}
    </>
  );
}
