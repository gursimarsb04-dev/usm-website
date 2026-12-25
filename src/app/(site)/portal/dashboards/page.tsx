import Link from 'next/link';
import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import DataTable from '@/components/dashboard/DataTable';
import PageHeader from '@/components/dashboard/PageHeader';
import { fmtDate } from '@/lib/dashboard';
import { DASHBOARD_AUDIENCES } from '@/lib/dashboard-slug';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

type Row = { id: string; slug: string; title: string; audience: string; status: string; owner_id: string | null; updated_at: string; created_by: string };
const TONE: Record<string, 'good' | 'warn' | 'neutral' | 'bad'> = { published: 'good', pending: 'warn', draft: 'neutral', archived: 'bad' };

const BUILT_IN = [
  { href: '/portal/dashboards/marketing', title: 'Marketing', body: 'Are we shipping, what works, where signups come from, and is the Ad Grants account safe.' },
  { href: '/portal/command', title: 'Operations', body: 'Grants, approvals, open forms, donations and the gaps to fix.' },
  { href: '/portal/chapters', title: 'Chapters', body: 'Health score for every chapter in the network.' },
];

export default async function DashboardsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const { data, error } = await safeQuery<Row>(
    portalDb().from('dashboards').select('id, slug, title, audience, status, owner_id, updated_at, created_by').neq('status', 'archived').order('updated_at', { ascending: false }),
  );
  return (
    <>
      <PageHeader
        title="Dashboards"
        description="Build a view from the approved numbers. Staff and director dashboards publish straight away for directors; chapter, funder and public ones go through Review."
        actions={<Link href="/portal/dashboards/new" className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">New dashboard</Link>}
      />
      {ctx.role === 'director' && (
        <ul className="mb-10 grid gap-4 md:grid-cols-3">
          {BUILT_IN.map((d) => (
            <li key={d.href}>
              <Link href={d.href} className="block h-full rounded-panel border border-rule bg-white p-5 hover:border-brand">
                <span className="font-display text-lg font-bold text-teal">{d.title}</span>
                <span className="mt-1 block text-sm text-muted">{d.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mb-3 font-display text-lg font-bold text-teal">Dashboards you built</h2>
      {error ? <p className="text-sm text-amber-800">{error}</p> : !data.length ? (
        <p className="rounded-panel bg-mist/60 p-6 text-sm text-teal-soft">No custom dashboards yet.</p>
      ) : (
        <DataTable
          rows={data}
          rowKey={(r) => r.id}
          columns={[
            { header: 'Title', cell: (r) => <Link href={`/portal/d/${r.slug}?preview=1`} className="font-semibold text-teal hover:underline">{r.title}</Link> },
            { header: 'For', cell: (r) => DASHBOARD_AUDIENCES.find((a) => a.key === r.audience)?.label ?? r.audience },
            { header: 'Status', cell: (r) => <Badge tone={TONE[r.status]}>{r.status}</Badge> },
            { header: 'Made by', cell: (r) => (r.owner_id === ctx.userId ? 'You' : r.created_by) },
            { header: 'Updated', cell: (r) => fmtDate(r.updated_at) },
          ]}
        />
      )}
    </>
  );
}
