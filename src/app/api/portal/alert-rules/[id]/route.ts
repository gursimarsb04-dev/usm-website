import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isUuid } from '@/lib/crm';

export const dynamic = 'force-dynamic';

const OPS = ['gt', 'gte', 'lt', 'lte', 'eq', 'ne'];

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if ('active' in b) patch.active = b.active === true;
  if ('op' in b) {
    if (!OPS.includes(b.op)) return badRequest('Unknown comparison');
    patch.op = b.op;
  }
  if ('threshold' in b) {
    const n = Number(b.threshold);
    if (!Number.isFinite(n)) return badRequest('Threshold must be a number');
    patch.threshold = n;
  }
  if (!Object.keys(patch).length) return badRequest('Nothing to change');
  // A changed rule starts fresh, so it can post again.
  if ('op' in patch || 'threshold' in patch) patch.last_firing = false;
  const { error: dbErr } = await portalDb().from('alert_rules').update(patch).eq('id', params.id);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
