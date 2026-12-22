import { NextResponse } from 'next/server';
import { parseSourceInput } from '@/lib/org-setup';
import { templateFor } from '@/lib/pack-templates';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// POST { template?, key, kind, name, external, hint?, tab_rule?, columns? }: add or update one of
// the director's org's sources (RLS keeps it in their org). An existing source keeps its own
// config as the template, so a re-save only changes aliases, letters and the tab rule.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  const db = portalDb();
  const key = String(b.key ?? '').trim();
  const { data: existing } = await db.from('org_sources').select('id, config, kind').eq('key', key).maybeSingle();
  const template = existing?.kind === 'sheet' ? existing.config : templateFor(b.template)?.config ?? null;
  const parsed = parseSourceInput(b, template as Record<string, unknown> | null);
  if (!parsed.ok) return badRequest(parsed.error);
  const row = { ...parsed.value, updated_at: new Date().toISOString() };
  const res = existing
    ? await db.from('org_sources').update(row).eq('id', existing.id).select('id').single()
    : await db.from('org_sources').insert({ ...row, active: true }).select('id').single();
  if (res.error) return badRequest(res.error.message);
  return NextResponse.json({ ok: true, id: res.data.id });
}

// PATCH { key, active }: pause or resume syncing a source.
export async function PATCH(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (typeof b.active !== 'boolean') return badRequest('active must be true or false');
  const { data, error: e } = await portalDb().from('org_sources').update({ active: b.active, updated_at: new Date().toISOString() })
    .eq('key', String(b.key ?? '')).select('id');
  if (e) return badRequest(e.message);
  if (!data?.length) return badRequest('No such source');
  return NextResponse.json({ ok: true });
}
