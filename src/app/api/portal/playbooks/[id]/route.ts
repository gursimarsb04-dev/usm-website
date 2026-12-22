import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const status = str(body.status, 20);
  if (!['draft', 'published', 'archived'].includes(status)) return badRequest('Invalid status');
  const { data, error: dbErr } = await portalDb().from('playbooks').update({ status }).eq('id', params.id).select('id, status').maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(data);
}
