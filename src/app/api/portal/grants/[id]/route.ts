import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { GRANT_STAGES } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

const STAGE_KEYS = new Set<string>(GRANT_STAGES.map((s) => s.key));

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const { data, error: dbErr } = await portalDb().from('grants').select('*').eq('id', params.id).maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (ctx.role === 'sevadaar' && data.owner_id !== ctx.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const { data: history } = await portalDb()
    .from('grant_stage_history')
    .select('*')
    .eq('grant_id', params.id)
    .order('changed_at', { ascending: false });
  return NextResponse.json({ grant: data, history: history ?? [] });
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const { data: existing } = await portalDb().from('grants').select('*').eq('id', params.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (ctx.role === 'sevadaar' && existing.owner_id !== ctx.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const patch: Record<string, unknown> = {};
  for (const key of ['title', 'funder', 'notes', 'platform_url', 'doc_link', 'drive_folder_url', 'deadline', 'decision_date', 'report_due'] as const) {
    if (key in body) patch[key] = str(body[key], key === 'notes' ? 4000 : 500) || null;
  }
  if ('amount' in body) patch.amount = body.amount === '' || body.amount == null ? null : Number(body.amount);
  if ('owner_id' in body && ctx.role === 'director') {
    const owner = str(body.owner_id, 64);
    patch.owner_id = owner === 'me' ? ctx.userId : owner || null;
  }
  if ('draft_zero_checklist' in body && Array.isArray(body.draft_zero_checklist)) {
    patch.draft_zero_checklist = body.draft_zero_checklist;
  }
  if ('stage' in body && ctx.role === 'director') {
    const stage = str(body.stage, 40);
    if (!STAGE_KEYS.has(stage)) return badRequest('Invalid stage');
    // Prefer RPC so history is written
    const { data, error: rpcErr } = await portalDb().rpc('move_grant_stage', {
      p_grant_id: params.id,
      p_stage: stage,
    });
    if (rpcErr) return badRequest(rpcErr.message);
    // continue with other fields
    delete patch.stage;
    if (Object.keys(patch).length) {
      const { error: upErr } = await portalDb().from('grants').update(patch).eq('id', params.id);
      if (upErr) return badRequest(upErr.message);
    }
    const { data: grant } = await portalDb().from('grants').select('*').eq('id', params.id).single();
    return NextResponse.json(grant ?? data);
  }

  // Sevadaars propose a stage move; a director approves it in Review (migration 025).
  let stageProposed = false;
  if ('stage' in body && ctx.role !== 'director') {
    const stage = str(body.stage, 40);
    if (stage && stage !== existing.stage) {
      if (!STAGE_KEYS.has(stage)) return badRequest('Invalid stage');
      const { error: propErr } = await portalDb().rpc('request_approval', {
        p_kind: 'grant_stage',
        p_payload: { grant_id: params.id, stage, summary: `Move "${existing.title}" to ${stage.replace(/_/g, ' ')}` },
      });
      if (propErr && propErr.code !== '23505') return badRequest(propErr.message);
      stageProposed = true;
    }
  }

  if (!Object.keys(patch).length) return NextResponse.json({ ...existing, stage_proposed: stageProposed });
  const { data, error: dbErr } = await portalDb().from('grants').update(patch).eq('id', params.id).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ...data, stage_proposed: stageProposed });
}
