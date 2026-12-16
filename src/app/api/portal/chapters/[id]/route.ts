import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if ('network_status' in body) {
    const ns = str(body.network_status, 20);
    if (!['active', 'inactive', 'unknown'].includes(ns)) return badRequest('Invalid network_status');
    patch.network_status = ns;
  }
  if ('leaders_confirmed' in body) patch.leaders_confirmed = Boolean(body.leaders_confirmed);
  if ('is_current' in body) patch.is_current = Boolean(body.is_current);
  if ('status' in body) patch.status = str(body.status, 40);
  if ('year' in body) patch.year = str(body.year, 20) || null;

  const { data, error: dbErr } = await portalDb().from('ssas').update(patch).eq('id', params.id).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
