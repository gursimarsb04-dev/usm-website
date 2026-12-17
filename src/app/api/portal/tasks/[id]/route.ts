import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { TASK_STATUSES } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

const STATUS = new Set<string>(TASK_STATUSES.map((s) => s.key));

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const { data: existing } = await portalDb().from('tasks').select('*').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (ctx.role === 'sevadaar' && existing.owner_id !== ctx.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const patch: Record<string, unknown> = {};
  if ('title' in body) patch.title = str(body.title, 200);
  if ('description' in body) patch.description = str(body.description, 4000) || null;
  if ('status' in body) {
    const status = str(body.status, 40);
    if (!STATUS.has(status)) return badRequest('Invalid status');
    patch.status = status;
  }
  if ('due_date' in body) patch.due_date = str(body.due_date, 20) || null;
  if ('owner_id' in body && ctx.role === 'director') patch.owner_id = str(body.owner_id, 64) || null;
  if ('project_id' in body && ctx.role === 'director') patch.project_id = str(body.project_id, 64) || null;

  const { data, error: dbErr } = await portalDb().from('tasks').update(patch).eq('id', params.id).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
