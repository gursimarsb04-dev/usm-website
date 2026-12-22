import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { isRecordType, isUuid } from '@/lib/crm';

export const dynamic = 'force-dynamic';

// Propose a merge; it waits in the review queue for a director.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!isRecordType(b.type) || !isUuid(b.keep) || !isUuid(b.drop)) return badRequest('Pick the two records');
  const { data, error: dbErr } = await portalDb().rpc('request_record_merge', {
    p_type: b.type, p_keep: b.keep, p_drop: b.drop, p_reason: str(b.reason, 300) || null,
  });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ approval_id: data });
}
