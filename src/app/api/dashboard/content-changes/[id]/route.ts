import { NextResponse } from 'next/server';
import { dashboardDb, getDashboardContext } from '@/lib/dashboard';

// POST { "decision": "approve" | "reject" }
// Directors only. Records the decision on a pending content_changes row.
// Applying an approved change to its target table is intentionally not done
// here yet; a publisher job (or a follow-up) should pick up approved = true.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const ctx = await getDashboardContext();
  if (ctx.status === 'no-env') {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }
  if (ctx.status !== 'ok') {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }
  if (ctx.role !== 'director') {
    return NextResponse.json({ error: 'Directors only' }, { status: 403 });
  }

  let decision: unknown;
  try {
    ({ decision } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (decision !== 'approve' && decision !== 'reject') {
    return NextResponse.json({ error: 'decision must be "approve" or "reject"' }, { status: 400 });
  }

  try {
    const { data, error } = await dashboardDb()
      .from('content_changes')
      .update({
        approved: decision === 'approve',
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
      })
      .eq('id', params.id)
      .is('approved', null)
      .select('id, approved')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) {
      return NextResponse.json({ error: 'Change not found or already reviewed' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id: data.id, approved: data.approved });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Update failed' }, { status: 500 });
  }
}
