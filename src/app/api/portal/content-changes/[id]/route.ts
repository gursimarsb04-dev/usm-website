import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// POST { decision: 'approve' | 'reject' | 'revert' }
// Approve applies the patch via apply_content_change().
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;

  let decision: unknown;
  try {
    ({ decision } = await req.json());
  } catch {
    return badRequest('Invalid JSON body');
  }
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'revert') {
    return badRequest('decision must be approve, reject, or revert');
  }

  if (decision === 'approve') {
    const { data, error: rpcErr } = await portalDb().rpc('apply_content_change', { p_change_id: params.id });
    if (rpcErr) return badRequest(rpcErr.message);
    return NextResponse.json({ ok: true, change: data });
  }

  if (decision === 'revert') {
    const { data, error: rpcErr } = await portalDb().rpc('revert_content_change', { p_change_id: params.id });
    if (rpcErr) return badRequest(rpcErr.message);
    return NextResponse.json({ ok: true, change: data });
  }

  const { data, error: dbErr } = await portalDb()
    .from('content_changes')
    .update({
      approved: false,
      status: 'rejected',
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
    })
    .eq('id', params.id)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Change not found or already reviewed' }, { status: 404 });
  return NextResponse.json({ ok: true, change: data });
}
