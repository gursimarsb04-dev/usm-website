import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { cleanRecord, isRecordType, TABLE } from '@/lib/crm';

export const dynamic = 'force-dynamic';

// Create a person or organization. RLS: staff create staff-visible records; directors any.
export async function POST(req: Request, { params }: { params: { type: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  if (!isRecordType(params.type)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const r = cleanRecord(params.type, body, { create: true, director: ctx.role === 'director' });
  if (!r.ok) return badRequest(r.error);
  const row = { owner_id: ctx.userId, ...r.patch };
  const { data, error: dbErr } = await portalDb().from(TABLE[params.type]).insert(row).select('id').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
