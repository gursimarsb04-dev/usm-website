import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isUuid } from '@/lib/crm';
import { cleanDashboard } from '@/lib/dashboard-save';

export const dynamic = 'force-dynamic';

// Save a draft. RLS: owners edit their drafts; directors edit any. A published dashboard is
// changed by a director, or goes back through approval.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const c = await cleanDashboard(await req.json().catch(() => ({})));
  if ('error' in c) return badRequest(c.error as string);
  // Any edit makes it a draft again, so a changed dashboard is re-published (or re-approved).
  const { data, error: dbErr } = await portalDb().from('dashboards').update({ ...c.row, status: 'draft' }).eq('id', params.id).select('id, slug').maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Only drafts you own can be edited' }, { status: 403 });
  return NextResponse.json(data);
}

export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data } = await portalDb().from('dashboards').delete().eq('id', params.id).select('id');
  if (!data?.length) return NextResponse.json({ error: 'Only drafts you own can be deleted' }, { status: 403 });
  return NextResponse.json({ ok: true });
}
