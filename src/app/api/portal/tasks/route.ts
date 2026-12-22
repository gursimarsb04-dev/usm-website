import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { TASK_STATUSES } from '@/lib/dashboard';
import { PRIORITIES } from '@/lib/work';

export const dynamic = 'force-dynamic';

const STATUS = new Set<string>(TASK_STATUSES.map((s) => s.key));
const PRIORITY = new Set<string>(PRIORITIES.map((p) => p.key));

export async function GET() {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  let q = portalDb().from('tasks').select('*').order('due_date', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  const { data, error: dbErr } = await q;
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar', 'ssa_leader']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const title = str(body.title, 200);
  if (!title) return badRequest('Title is required');
  const status = str(body.status, 40) || 'todo';
  if (!STATUS.has(status)) return badRequest('Invalid status');
  const priority = str(body.priority, 20) || 'normal';
  if (!PRIORITY.has(priority)) return badRequest('Invalid priority');
  const owner_id = ctx.role === 'director' ? str(body.owner_id, 64) || ctx.userId : ctx.userId;
  // Chapter leaders only create tasks for their own chapter (RLS enforces it too).
  const ssa_id = ctx.role === 'ssa_leader' ? ctx.ssa?.id ?? null : str(body.ssa_id, 64) || null;
  if (ctx.role === 'ssa_leader' && !ssa_id) return badRequest('No chapter linked to your account');
  const row = {
    title,
    description: str(body.description, 4000) || null,
    status,
    owner_id,
    due_date: str(body.due_date, 20) || null,
    project_id: str(body.project_id, 64) || null,
    linked_grant_id: str(body.linked_grant_id, 64) || null,
    ssa_id,
    priority,
  };
  const { data, error: dbErr } = await portalDb().from('tasks').insert(row).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
