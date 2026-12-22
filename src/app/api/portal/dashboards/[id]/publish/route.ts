import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isUuid } from '@/lib/crm';
import { needsApproval } from '@/lib/dashboard-slug';

export const dynamic = 'force-dynamic';

// Directors publish staff and director dashboards directly; other audiences go through Review.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { action } = await req.json().catch(() => ({ action: 'publish' }));
  const db = portalDb();
  const { data: d } = await db.from('dashboards').select('audience, status, version').eq('id', params.id).maybeSingle();
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (action === 'archive') {
    await db.from('dashboards').update({ status: 'archived' }).eq('id', params.id);
    return NextResponse.json({ ok: true });
  }
  if (action === 'unpublish') {
    await db.from('dashboards').update({ status: 'draft' }).eq('id', params.id);
    return NextResponse.json({ ok: true });
  }
  if (needsApproval(d.audience)) return badRequest('This audience needs an approval: submit it for review');
  const { error: dbErr } = await db.from('dashboards').update({ status: 'published', version: d.version + 1 }).eq('id', params.id);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
