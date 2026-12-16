import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { GRANT_STAGES } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

const STAGE_KEYS = new Set<string>(GRANT_STAGES.map((s) => s.key));

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const stage = str(body.stage, 40);
  if (!STAGE_KEYS.has(stage)) return badRequest('Invalid stage');
  const { data, error: rpcErr } = await portalDb().rpc('move_grant_stage', {
    p_grant_id: params.id,
    p_stage: stage,
  });
  if (rpcErr) return badRequest(rpcErr.message);
  return NextResponse.json(data);
}
