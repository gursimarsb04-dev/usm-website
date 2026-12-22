import { NextResponse } from 'next/server';
import { normalizeScope, parseConfigPatch } from '@/lib/agent-admin';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// PATCH { scope?: 'default' | 'channel:C…', runtime?, model?, effort?, agent_id?, environment_id?, monthly_budget?, per_run? }
// A channel scope that has no row yet is created from the default row's settings.
export async function PATCH(req: Request) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  const scope = normalizeScope(b.scope);
  if (!scope) return badRequest('Channel IDs look like C0123ABCD');
  const parsed = parseConfigPatch(b);
  if (!parsed.ok) return badRequest(parsed.error);

  const db = portalDb();
  if (parsed.value.routine_profile_id) {
    const { data: who } = await db.from('profiles').select('role').eq('id', parsed.value.routine_profile_id).maybeSingle();
    if (!who || !['director', 'usm_admin'].includes(who.role)) return badRequest('Scheduled posts must run as a director');
  }
  const { data: existing, error: readErr } = await db.from('agent_configs').select('*').in('scope', ['default', scope]);
  if (readErr) return badRequest(readErr.message);
  const own = existing?.find((r) => r.scope === scope);
  const base = existing?.find((r) => r.scope === 'default');
  const next = { ...(own ?? base ?? {}), ...parsed.value };
  if (next.runtime === 'managed' && (!next.agent_id || !next.environment_id)) {
    return badRequest('Add the agent ID and environment ID (from `ant apply`) before switching to Managed');
  }
  if (Number(next.per_run_cents) > Number(next.monthly_budget_cents)) return badRequest('Per-question cap cannot be more than the monthly budget');

  const write = own
    ? db.from('agent_configs').update({ ...parsed.value, updated_by: ctx.userId }).eq('id', own.id)
    : db.from('agent_configs').insert({
      scope, runtime: next.runtime, model: next.model, effort: next.effort, skills: base?.skills ?? [],
      agent_id: next.agent_id ?? null, environment_id: next.environment_id ?? null,
      monthly_budget_cents: next.monthly_budget_cents, per_run_cents: next.per_run_cents,
      routine_profile_id: next.routine_profile_id ?? null, updated_by: ctx.userId,
    });
  const { error: dbErr } = await write;
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true, scope });
}

// DELETE ?scope=channel:C… removes a channel override (the default row cannot be removed).
export async function DELETE(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const scope = normalizeScope(new URL(req.url).searchParams.get('scope'));
  if (!scope || scope === 'default') return badRequest('Only channel overrides can be removed');
  const { error: dbErr } = await portalDb().from('agent_configs').delete().eq('scope', scope);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
