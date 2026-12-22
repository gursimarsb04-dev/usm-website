import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isUuid } from '@/lib/crm';

export const dynamic = 'force-dynamic';

// Ask a director to publish. Flag Sikhi content so a named Sikhi reviewer signs off first.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const { data: d } = await portalDb().from('dashboards').select('title, slug').eq('id', params.id).maybeSingle();
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data, error: dbErr } = await portalDb().rpc('request_approval', {
    p_kind: 'dashboard',
    p_payload: { dashboard_id: params.id, slug: d.slug, summary: `Publish dashboard "${d.title}"` },
    p_sikhi: body.sikhi === true,
  });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ approval_id: data });
}
