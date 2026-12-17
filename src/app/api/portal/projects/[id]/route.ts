import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if ('title' in body) patch.title = str(body.title, 200);
  if ('description' in body) patch.description = str(body.description, 4000) || null;
  if ('status' in body) patch.status = str(body.status, 40);
  if ('owner_id' in body) patch.owner_id = str(body.owner_id, 64) || null;
  if ('due_date' in body) patch.due_date = str(body.due_date, 20) || null;
  const { data, error: dbErr } = await portalDb().from('projects').update(patch).eq('id', params.id).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
