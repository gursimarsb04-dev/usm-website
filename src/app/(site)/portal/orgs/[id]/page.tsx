import { notFound, redirect } from 'next/navigation';
import CrmRecordView from '@/components/portal/CrmRecordView';
import { isUuid } from '@/lib/crm';
import { loadRecord } from '@/lib/crm-data';
import { okPortal } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function OrgPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  if (!isUuid(params.id)) notFound();
  const data = await loadRecord('organization', params.id);
  if (!data) notFound();
  return <CrmRecordView type="organization" data={data} isDirector={ctx.role === 'director'} userId={ctx.userId} />;
}
