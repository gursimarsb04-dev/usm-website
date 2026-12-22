import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { cleanRecord, isRecordType, isUuid, TABLE } from '@/lib/crm';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: { type: string; id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (!isRecordType(params.type) || !isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const r = cleanRecord(params.type, body, { create: false, director: ctx.role === 'director' });
  if (!r.ok) return badRequest(r.error);
  const { data, error: dbErr } = await portalDb().from(TABLE[params.type]).update(r.patch).eq('id', params.id).select('id').maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Not found or not allowed' }, { status: 404 });
  return NextResponse.json(data);
}
