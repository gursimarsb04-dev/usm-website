import { NextResponse } from 'next/server';
import { dashboardDb, getDashboardContext } from '@/lib/dashboard';
import { isDirector } from '@/lib/roles';

// POST { "decision": "approve" | "reject" | "revert" }
// Approving applies the patch via apply_content_change().
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const ctx = await getDashboardContext();
  if (ctx.status === 'no-env') {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }
  if (ctx.status !== 'ok') {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }
  if (!isDirector(ctx.role)) {
    return NextResponse.json({ error: 'Directors only' }, { status: 403 });
  }

  let decision: unknown;
  try {
    ({ decision } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'revert') {
    return NextResponse.json({ error: 'decision must be approve, reject, or revert' }, { status: 400 });
  }

  try {
    if (decision === 'approve') {
      const { data, error } = await dashboardDb().rpc('apply_content_change', { p_change_id: params.id });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, id: params.id, applied: true, change: data });
    }
    if (decision === 'revert') {
      const { data, error } = await dashboardDb().rpc('revert_content_change', { p_change_id: params.id });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, id: params.id, reverted: true, change: data });
    }

    const { data, error } = await dashboardDb()
      .from('content_changes')
      .update({
        approved: false,
        status: 'rejected',
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
      })
      .eq('id', params.id)
      .select('id, approved, status')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) {
      return NextResponse.json({ error: 'Change not found or already reviewed' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id: data.id, approved: data.approved, status: data.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Update failed' }, { status: 500 });
  }
}
