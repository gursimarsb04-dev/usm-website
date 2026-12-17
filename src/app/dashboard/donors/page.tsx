import EmptyState from '@/components/EmptyState';
import DataNotice from '@/components/dashboard/DataNotice';
import DataTable from '@/components/dashboard/DataTable';
import PageHeader from '@/components/dashboard/PageHeader';
import StatCard from '@/components/dashboard/StatCard';
import { dashboardDb, fmtDate, fmtMoney, okContext, safe } from '@/lib/dashboard';

type Donor = { id: string; display_name: string | null; email: string | null };
type Gift = { donor_id: string; amount: number | null; gift_date: string | null };

// Donor data is directors-only and is deliberately never passed to any AI
// helper, webhook payload or prompt. Keep it that way.
export default async function DonorsPage() {
  const ctx = await okContext();
  if (!ctx) return null;

  if (ctx.role !== 'director') {
    return (
      <EmptyState
        title="Directors only"
        body="Donor records are restricted to Directors. If you need donor information for your work, ask a Director."
        actionLabel="Back to overview"
        actionHref="/dashboard"
      />
    );
  }

  const db = dashboardDb();
  const [donors, gifts] = await Promise.all([
    safe<Donor>(db.from('donors').select('id, display_name, email').order('display_name')),
    safe<Gift>(db.from('gifts').select('donor_id, amount, gift_date')),
  ]);

  const totals = new Map<string, { total: number; count: number; last: string | null }>();
  for (const g of gifts.data) {
    const t = totals.get(g.donor_id) ?? { total: 0, count: 0, last: null };
    t.total += Number(g.amount ?? 0);
    t.count += 1;
    if (g.gift_date && (!t.last || g.gift_date > t.last)) t.last = g.gift_date;
    totals.set(g.donor_id, t);
  }
  const grand = gifts.data.reduce((n, g) => n + Number(g.amount ?? 0), 0);

  return (
    <>
      <PageHeader
        eyebrow="Director only"
        title="Donors"
        description="Donor and gift records. This data is never sent to AI helpers or included in any AI request."
      />
      <DataNotice errors={[donors.error, gifts.error]} what="donor" />
      {donors.data.length === 0 ? (
        <EmptyState
          title="No donor data yet"
          body="When donors and gifts are added to Supabase, totals and a donor list will appear here. Nothing on this page is ever sent to AI."
        />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
            <StatCard label="Donors" value={donors.data.length} />
            <StatCard label="Gifts" value={gifts.data.length} />
            <StatCard label="Total given" value={fmtMoney(grand)} />
          </div>
          <DataTable<Donor>
            rows={donors.data}
            rowKey={(d) => d.id}
            columns={[
              {
                header: 'Donor',
                cell: (d) => <span className="font-semibold text-teal">{d.display_name ?? '—'}</span>,
              },
              { header: 'Email', cell: (d) => d.email ?? '—' },
              { header: 'Gifts', cell: (d) => totals.get(d.id)?.count ?? 0 },
              { header: 'Total', cell: (d) => fmtMoney(totals.get(d.id)?.total ?? 0) },
              { header: 'Last gift', cell: (d) => fmtDate(totals.get(d.id)?.last) },
            ]}
          />
        </>
      )}
    </>
  );
}
