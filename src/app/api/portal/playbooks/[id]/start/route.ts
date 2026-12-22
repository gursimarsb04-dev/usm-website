import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { isYmd } from '@/lib/work';

export const dynamic = 'force-dynamic';

// start_playbook() checks who may start what (staff; leaders for their own chapter).
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar', 'ssa_leader']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const anchor = str(body.anchor_date, 10);
  if (!isYmd(anchor)) return badRequest('Pick a date');
  const ssa = ctx.role === 'ssa_leader' ? ctx.ssa?.id ?? null : str(body.ssa_id, 64) || null;
  const { data, error: dbErr } = await portalDb().rpc('start_playbook', {
    p_playbook: params.id, p_anchor: anchor, p_ssa: ssa, p_title: str(body.title, 200) || null,
  });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ project_id: data });
}
