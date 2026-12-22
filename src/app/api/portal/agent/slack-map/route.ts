import { NextResponse } from 'next/server';
import { parseSlackId } from '@/lib/agent-admin';
import { isUuid } from '@/lib/crm';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

// POST { profile_id, slack_user_id }: link (or, with an empty ID, unlink) a person's Slack account.
// The agent only answers people who are linked, and acts with that person's portal permissions.
export async function POST(req: Request) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!isUuid(String(b.profile_id ?? ''))) return badRequest('Pick a person');
  const parsed = parseSlackId(b.slack_user_id);
  if (!parsed.ok) return badRequest(parsed.error);
  const { error: dbErr } = await portalDb().from('profiles').update({ slack_user_id: parsed.value }).eq('id', b.profile_id);
  if (dbErr) return badRequest(/profiles_slack_user_uidx|duplicate/.test(dbErr.message) ? 'That Slack ID is already linked to someone else' : dbErr.message);
  return NextResponse.json({ ok: true });
}
