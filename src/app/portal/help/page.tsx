
import Link from 'next/link';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export default async function HelpListPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;
  let q = portalDb().from('help_requests').select('*, ssas(name, slug)').order('created_at', { ascending: false });
  if (ctx.role === 'sevadaar') q = q.eq('assigned_to', ctx.userId);
  const { data, error } = await safeQuery(q.limit(50));
  return (
    <>
      <PageHeader eyebrow="Help" title="Help requests" description="Triage chapter asks, assign owners, and reply in-thread." />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <Panel className="mt-6" title={`${data.length} requests`}>
        {!data.length ? (
          <EmptyState title="No help requests" body="When a chapter leader submits a request, it lands here." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {data.map((h: any) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <Link href={`/portal/help/${h.id}`} className="font-semibold text-teal hover:underline">
                    {(h.ssas as any)?.name || 'Chapter'} · {h.category}
                  </Link>
                  <p className="text-sm text-teal-soft line-clamp-2">{h.description}</p>
                </div>
                <Badge>{h.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
