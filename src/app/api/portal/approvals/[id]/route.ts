import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { revalidateSitePaths } from '@/lib/revalidate-site';

export const dynamic = 'force-dynamic';

// POST { action: 'approve' | 'reject' | 'revert' | 'sikhi_signoff' | 'mark_live' }
// The RPCs (migration 021) enforce who may do what: decide/revert need a director; sign-off needs a
// named Sikhi reviewer (who may be a sevadaar). Approving a site_edit writes site_sections, so the
// affected pages are revalidated straight away.
// mark_live: an approved Slack website update is only queued; a person changes the site, then says so
// here. mark_staged_update_live (032) checks the director and the Sikhi sign-off and records who did it.
const ACTIONS = ['approve', 'reject', 'revert', 'sikhi_signoff', 'mark_live'] as const;
type Action = (typeof ACTIONS)[number];

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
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
  const rpc =
    action === 'sikhi_signoff'
      ? db.rpc('sikhi_signoff', { p_id: params.id })
      : action === 'revert'
        ? db.rpc('revert_approval', { p_id: params.id })
        : action === 'mark_live'
          ? db.rpc('mark_staged_update_live', { p_approval: params.id })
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
