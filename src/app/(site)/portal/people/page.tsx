import { redirect } from 'next/navigation';
import CrmListView, { type ListParams } from '@/components/portal/CrmListView';
import { okPortal } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function PeoplePage({ searchParams }: { searchParams: ListParams }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  return <CrmListView type="person" params={searchParams} userId={ctx.userId} isDirector={ctx.role === 'director'} />;
}
