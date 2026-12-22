import { redirect } from 'next/navigation';
import CrmListView, { type ListParams } from '@/components/portal/CrmListView';
import { okPortal } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function OrgsPage({ searchParams }: { searchParams: ListParams }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  return <CrmListView type="organization" params={searchParams} userId={ctx.userId} isDirector={ctx.role === 'director'} />;
}
