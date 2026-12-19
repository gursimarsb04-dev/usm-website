
import PageHeader from '@/components/dashboard/PageHeader';
import EmptyState from '@/components/EmptyState';
import ChaptersClient from '@/components/portal/ChaptersClient';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { redirect } from 'next/navigation';

export default async function ChaptersPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const { data, error } = await safeQuery(
    portalDb().from('ssas').select('id, name, school, slug, network_status, is_current, leaders_confirmed, status, year').order('name')
  );
  return (
    <>
      <PageHeader
        eyebrow="Chapters"
        title="SSA network"
        description="Confirm which chapters are current, active, and ready to show leaders publicly."
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      {!data.length ? (
        <EmptyState title="No chapters" body="Run seed.sql after migrations." className="mt-6" />
      ) : (
        <ChaptersClient chapters={data} />
      )}
      <p className="mt-4 text-sm text-teal-soft">
        Public directory lists chapters marked current. The site headline stays “40+ SSAs” until you change site settings.
      </p>
    </>
  );
}
