import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

const KINDS = ['record_change', 'grant_stage', 'metric', 'dashboard', 'email_draft'];

// Propose a change for a director to approve (request_approval, migration 025). The database
// validates each kind's payload and refuses fields it may not change.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!KINDS.includes(b.kind)) return badRequest('Unknown kind');
  if (!b.payload || typeof b.payload !== 'object' || Array.isArray(b.payload)) return badRequest('Missing payload');
  const { data, error: dbErr } = await portalDb().rpc('request_approval', { p_kind: b.kind, p_payload: b.payload, p_sikhi: b.sikhi === true });
  if (dbErr) return badRequest(dbErr.code === '23505' ? 'A change for this is already waiting' : dbErr.message);
  return NextResponse.json({ approval_id: data });
}
