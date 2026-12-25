import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requireDirector, requirePortal } from '@/lib/portal-api';
import { revalidateSitePaths } from '@/lib/revalidate-site';

export const dynamic = 'force-dynamic';

// POST { action: 'approve' | 'reject' | 'revert' | 'sikhi_signoff' | 'mark_live' }
// The RPCs (migration 021) enforce who may do what: decide/revert need a director; sign-off needs a
// named Sikhi reviewer (who may be a sevadaar). Approving a site_edit writes site_sections, so the
// affected pages are revalidated straight away.
// mark_live: an approved Slack website update is only queued; a person changes the site, then says so
// here. RLS (017) lets directors update staged_website_updates, its trigger blocks one still missing a
// Sikhi sign-off, and the mirror trigger (021) moves the approval to applied.
const ACTIONS = ['approve', 'reject', 'revert', 'sikhi_signoff', 'mark_live'] as const;
type Action = (typeof ACTIONS)[number];

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;

  let action: unknown;
  try {
    ({ action } = await req.json());
  } catch {
    return badRequest('Invalid JSON body');
  }
  if (!ACTIONS.includes(action as Action)) return badRequest('action must be approve, reject, revert, sikhi_signoff or mark_live');
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return badRequest('Invalid approval id');

  const db = portalDb();
  if (action === 'mark_live') {
    if (!requireDirector(ctx)) return NextResponse.json({ error: 'Only a director can do this' }, { status: 403 });
    const { data: a } = await db.from('approvals').select('kind, status, target_ref, payload').eq('id', params.id).maybeSingle();
    // Rows with a target_table are published by publish_staged_website_update (018), not by hand.
    if (!a || a.kind !== 'staged_update' || a.status !== 'approved' || a.payload?.target_table) return badRequest('This update is not waiting to go live');
    const { data: done, error: upErr } = await db.from('staged_website_updates')
      .update({ status: 'published', published_at: new Date().toISOString() })
      .eq('id', a.target_ref?.id).eq('status', 'approved_queued').select('id');
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: upErr.code === '42501' ? 403 : 400 });
    if (!done?.length) return badRequest('This update is not waiting to go live');
    return NextResponse.json({ ok: true });
  }
  const rpc =
    action === 'sikhi_signoff'
      ? db.rpc('sikhi_signoff', { p_id: params.id })
      : action === 'revert'
        ? db.rpc('revert_approval', { p_id: params.id })
        : db.rpc('decide_approval', { p_id: params.id, p_decision: action });
  const { data, error: rpcErr } = await rpc;
  if (rpcErr) {
    const status = rpcErr.code === '42501' ? 403 : rpcErr.code === 'P0002' ? 404 : 400;
    return NextResponse.json({ error: rpcErr.message }, { status });
  }

  const approval = data as { kind?: string; status?: string; applied_ref?: { paths?: unknown } } | null;
  let revalidated: string[] = [];
  if (approval?.kind === 'site_edit' && (action === 'approve' || action === 'revert')) {
    revalidated = revalidateSitePaths(approval.applied_ref?.paths);
  }
  return NextResponse.json({ ok: true, approval, revalidated });
}
