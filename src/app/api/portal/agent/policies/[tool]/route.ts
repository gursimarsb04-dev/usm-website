import { NextResponse } from 'next/server';
import { parsePolicyPatch } from '@/lib/agent-admin';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// PATCH { mode?: 'auto' | 'approve' | 'off', daily_limit?: number | '' }
export async function PATCH(req: Request, { params }: { params: { tool: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  if (!/^[a-z_]{3,40}$/.test(params.tool)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const db = portalDb();
  const { data: row, error: readErr } = await db.from('agent_policies').select('kind').eq('tool', params.tool).maybeSingle();
  if (readErr) return badRequest(readErr.message);
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = parsePolicyPatch(row.kind, await req.json().catch(() => ({})));
  if (!parsed.ok) return badRequest(parsed.error);
  const { error: dbErr } = await db.from('agent_policies').update(parsed.value).eq('tool', params.tool);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
