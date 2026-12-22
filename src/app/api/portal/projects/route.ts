import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  let q = portalDb().from('projects').select('*').order('due_date', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  const { data, error: dbErr } = await q;
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const title = str(body.title, 200);
  if (!title) return badRequest('Title is required');
  const row = {
    title,
    description: str(body.description, 4000) || null,
    status: str(body.status, 40) || 'planned',
    owner_id: str(body.owner_id, 64) || ctx.userId,
    due_date: str(body.due_date, 20) || null,
    linked_grant_id: str(body.linked_grant_id, 64) || null,
    ssa_id: str(body.ssa_id, 64) || null,
    priority: ['low', 'normal', 'high', 'urgent'].includes(str(body.priority, 20)) ? str(body.priority, 20) : 'normal',
  };
  const { data, error: dbErr } = await portalDb().from('projects').insert(row).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
