import { notFound, redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import DashboardBuilder from '@/components/portal/DashboardBuilder';
import { isUuid } from '@/lib/crm';
import { metricOptions } from '@/lib/dashboard-builder-data';
import { validateSpec } from '@/lib/dashboard-spec';
import { okPortal, portalDb } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function EditDashboardPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  if (!isUuid(params.id)) notFound();
  const { data: d } = await portalDb().from('dashboards').select('id, slug, audience, spec, status').eq('id', params.id).maybeSingle();
  if (!d) notFound();
  const v = validateSpec(d.spec);
  return (
    <>
      <PageHeader eyebrow="Dashboards" title="Edit dashboard" description={d.status === 'draft' ? undefined : 'Saving puts a published dashboard back to draft until it is published again.'} />
      <DashboardBuilder metrics={await metricOptions()} id={d.id} slug={d.slug} audience={d.audience} initial={v.ok ? v.spec : undefined} />
    </>
  );
}
