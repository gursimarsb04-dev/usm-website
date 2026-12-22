import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import DashboardBuilder from '@/components/portal/DashboardBuilder';
import { metricOptions } from '@/lib/dashboard-builder-data';
import { okPortal } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function NewDashboardPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const metrics = await metricOptions();
  return (
    <>
      <PageHeader eyebrow="Dashboards" title="New dashboard" description="Pick numbers from the approved metrics; nothing is typed in by hand." />
      {metrics.length ? <DashboardBuilder metrics={metrics} /> : <p className="text-sm text-amber-800">No approved metrics are visible to you yet.</p>}
    </>
  );
}
