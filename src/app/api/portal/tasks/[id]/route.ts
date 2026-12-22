import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { TASK_STATUSES } from '@/lib/dashboard';
import { PRIORITIES } from '@/lib/work';

export const dynamic = 'force-dynamic';

const STATUS = new Set<string>(TASK_STATUSES.map((s) => s.key));
const PRIORITY = new Set<string>(PRIORITIES.map((p) => p.key));

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar', 'ssa_leader']);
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
  if ('priority' in body) {
    const priority = str(body.priority, 20);
    if (!PRIORITY.has(priority)) return badRequest('Invalid priority');
    patch.priority = priority;
  }
  if ('owner_id' in body && ctx.role === 'director') patch.owner_id = str(body.owner_id, 64) || null;
  if ('project_id' in body && ctx.role === 'director') patch.project_id = str(body.project_id, 64) || null;

  if (!Object.keys(patch).length) return badRequest('Nothing to change');
  const { data, error: dbErr } = await portalDb().from('tasks').update(patch).eq('id', params.id).select('*').maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if ('status' in patch && patch.status !== existing.status) {
    await portalDb().from('activity').insert({
      subject_type: 'task', subject_id: existing.id, ssa_id: existing.ssa_id, verb: 'status_changed',
      summary: `"${existing.title}" moved from ${existing.status} to ${patch.status}`, actor_id: ctx.userId,
    });
  }
  return NextResponse.json(data);
}
