import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { isUuid } from '@/lib/crm';
import { hashShareToken, newShareToken } from '@/lib/share';

export const dynamic = 'force-dynamic';

// Directors create a read-only link to one published dashboard. The token is returned once.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!isUuid(b.dashboard_id)) return badRequest('Pick a dashboard');
  const label = str(b.label, 120);
  if (!label) return badRequest('Say who the link is for');
  const days = Math.round(Number(b.days ?? 30));
  if (!(days >= 1 && days <= 180)) return badRequest('Links last 1 to 180 days');
  const metricKeys = Array.isArray(b.metric_keys) ? b.metric_keys.filter((k: unknown) => typeof k === 'string' && /^[a-z0-9_]+$/.test(k)).slice(0, 40) : [];
  const db = portalDb();
  const { data: d } = await db.from('dashboards').select('status').eq('id', b.dashboard_id).maybeSingle();
  if (d?.status !== 'published') return badRequest('Publish the dashboard first');
  const token = newShareToken();
  const { error: dbErr } = await db.from('share_links').insert({
    dashboard_id: b.dashboard_id, label, token_hash: hashShareToken(token), metric_keys: metricKeys,
    expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  if (dbErr) return badRequest(dbErr.message);
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(req.url).origin;
  return NextResponse.json({ url: `${origin}/share/${token}` });
}

export async function DELETE(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const id = new URL(req.url).searchParams.get('id');
  if (!isUuid(id)) return badRequest('Bad link');
  const { error: dbErr } = await portalDb().from('share_links').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
