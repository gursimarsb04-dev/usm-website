import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// handover() moves open tasks, projects, grants, help requests and roles, and logs it.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const from = str(body.from, 64);
  const to = str(body.to, 64);
  if (!from || !to) return badRequest('Pick both people');
  const { data, error: dbErr } = await portalDb().rpc('handover', {
    p_from: from, p_to: to, p_ssa: str(body.ssa_id, 64) || null, p_note: str(body.note, 500) || null,
  });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
