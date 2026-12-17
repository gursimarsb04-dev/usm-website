
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import HelpThread from '@/components/portal/HelpThread';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export default async function HelpDetailPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;
  const { data } = await safeQuery(
    portalDb().from('help_requests').select('*, ssas(name, slug)').eq('id', params.id).limit(1)
  );
  const req = data[0] as any;
  if (!req) notFound();
  if (ctx.role === 'sevadaar' && req.assigned_to !== ctx.userId) redirect('/portal/help');

  const [{ data: messages }, { data: owners }] = await Promise.all([
    safeQuery(portalDb().from('help_request_messages').select('*').eq('request_id', params.id).order('created_at')),
    safeQuery<{ id: string; full_name: string | null }>(
      portalDb().from('profiles').select('id, full_name').in('role', ['director', 'usm_admin', 'sevadaar'])
    ),
  ]);

  return (
    <>
      <Link href="/portal/help" className="text-xs font-semibold text-teal-soft">← All requests</Link>
      <div className="mt-3" />
      <PageHeader
        eyebrow={req.category}
        title={(req.ssas as any)?.name || 'Chapter request'}
        description={req.description}
      />
      <HelpThread
        id={req.id}
        status={req.status}
        assignedTo={req.assigned_to}
        owners={owners}
        messages={messages as any}
        canAssign={ctx.role === 'director'}
      />
    </>
  );
}
