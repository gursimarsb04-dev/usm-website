import Badge from '@/components/dashboard/Badge';
import DataTable from '@/components/dashboard/DataTable';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { okContext } from '@/lib/dashboard';

type Row = { campaign: string; impressions: string; clicks: string; ctr: string; conversions: string };

// Placeholder rows until a Google Ads feed exists (planned: usm-website-backend).
const ROWS: Row[] = [
  { campaign: 'Example: Scholarships search', impressions: '—', clicks: '—', ctr: '—', conversions: '—' },
  { campaign: 'Example: Start an SSA', impressions: '—', clicks: '—', ctr: '—', conversions: '—' },
  { campaign: 'Example: Events', impressions: '—', clicks: '—', ctr: '—', conversions: '—' },
];

export default async function AdsPage() {
  const ctx = await okContext();
  if (!ctx) return null;

  return (
    <>
      <PageHeader
        eyebrow="Ads"
        title="Google Ads"
        description="Placeholder metrics. No Google Ads data is connected yet."
        actions={<Badge tone="gold">Placeholder</Badge>}
      />
      <DataTable<Row>
        rows={ROWS}
        rowKey={r => r.campaign}
        columns={[
          { header: 'Campaign', cell: r => <span className="font-semibold text-teal">{r.campaign}</span> },
          { header: 'Impressions', cell: r => r.impressions },
          { header: 'Clicks', cell: r => r.clicks },
          { header: 'CTR', cell: r => r.ctr },
          { header: 'Conversions (30d)', cell: r => r.conversions },
        ]}
      />
      <Panel title="Google Ad Grant compliance" className="mt-6">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          <li>Keep the account-level click-through rate at <strong>5% or higher</strong> every month.</li>
          <li>Record <strong>at least 1 conversion per month</strong> (e.g. event registration, SSA application, newsletter signup).</li>
          <li>Falling below either threshold for two consecutive months can suspend the grant.</li>
        </ul>
        <p className="mt-3 text-xs text-teal-ink/60">
          Review the current Ad Grants policy in Google Ads before relying on these numbers.
        </p>
      </Panel>
    </>
  );
}
