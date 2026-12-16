import PageHeader from '@/components/dashboard/PageHeader';
import GrantForm from '@/components/portal/GrantForm';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { redirect } from 'next/navigation';

export default async function NewGrantPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal/grants');
  const { data: owners } = await safeQuery<{ id: string; full_name: string | null }>(
    portalDb().from('profiles').select('id, full_name').in('role', ['director', 'usm_admin', 'sevadaar'])
  );
  return (
    <>
      <PageHeader eyebrow="Grants" title="New grant" description="Add an opportunity to the pipeline." />
      <div className="mt-6">
        <GrantForm owners={owners} canEditOwner />
      </div>
    </>
  );
}
