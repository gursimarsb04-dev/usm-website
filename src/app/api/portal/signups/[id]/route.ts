import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// Directors triage native form sign-ups (migration 016). RLS also limits
// updates to directors and USM admins; only the status can change.
const TABLES = { network: 'network_signups', program: 'program_interest' } as const;
const STATUSES = new Set(['new', 'contacted', 'archived']);

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const table = TABLES[body.kind as keyof typeof TABLES];
  if (!table) return badRequest('Unknown sign-up kind');
  if (!STATUSES.has(body.status)) return badRequest('Unknown status');

  const { data, error: dbErr } = await portalDb()
    .from(table)
    .update({ status: body.status })
    .eq('id', params.id)
    .select('id, status')
    .maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(data);
}
