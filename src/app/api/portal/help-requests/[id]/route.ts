import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const { data: existing } = await portalDb().from('help_requests').select('*').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (ctx.role === 'sevadaar' && existing.assigned_to !== ctx.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const patch: Record<string, unknown> = {};
  if ('status' in body) patch.status = str(body.status, 40);
  if ('assigned_to' in body && ctx.role === 'director') patch.assigned_to = str(body.assigned_to, 64) || null;
  if ('director_response' in body) patch.director_response = str(body.director_response, 4000) || null;
  if (patch.status === 'resolved') patch.resolved_at = new Date().toISOString();

  const { data, error: dbErr } = await portalDb()
    .from('help_requests')
    .update(patch)
    .eq('id', params.id)
    .select('*')
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
