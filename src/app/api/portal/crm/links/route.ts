import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { isUuid, LINK_KINDS, LINK_TYPES } from '@/lib/crm';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!LINK_TYPES.includes(b.from_type) || !LINK_TYPES.includes(b.to_type)) return badRequest('Unknown record type');
  if (!LINK_KINDS.includes(b.kind)) return badRequest('Unknown link');
  if (!isUuid(b.from_id) || !isUuid(b.to_id)) return badRequest('Pick both records');
  const { error: dbErr } = await portalDb().from('relationships').insert({
    from_type: b.from_type, from_id: b.from_id, kind: b.kind, to_type: b.to_type, to_id: b.to_id, note: str(b.note, 500) || null,
  });
  if (dbErr) return badRequest(dbErr.code === '23505' ? 'That link already exists' : dbErr.message);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const id = new URL(req.url).searchParams.get('id');
  if (!isUuid(id)) return badRequest('Bad link');
  const { data, error: dbErr } = await portalDb().from('relationships').delete().eq('id', id).select('id');
  if (dbErr) return badRequest(dbErr.message);
  if (!data?.length) return NextResponse.json({ error: 'Only the person who added a link, or a director, can remove it' }, { status: 403 });
  return NextResponse.json({ ok: true });
}
