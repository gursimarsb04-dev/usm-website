import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { requirePortal } from '@/lib/portal-api';
import { cleanPrivate, isUuid } from '@/lib/crm';

export const dynamic = 'force-dynamic';

// Private contact fields. RLS lets only directors and the record's owner read or write them;
// this route never returns them, it only saves.
export async function PUT(req: Request, { params }: { params: { type: string; id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (params.type !== 'person' || !isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const { error: dbErr } = await portalDb().from('person_private').upsert({ person_id: params.id, ...cleanPrivate(body) });
  if (dbErr) return NextResponse.json({ error: 'Only directors and the record owner can change contact details' }, { status: 403 });
  return NextResponse.json({ ok: true });
}
