import { NextResponse } from 'next/server';
import { buildQuestion, conversationId, safePage, type AskMode } from '@/lib/agent-chat';
import { badRequest, requirePortal } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// POST { question, mode?: 'ask' | 'notes', conversation, page?, context? }
// `context` is a short text of what the page shows; it travels inside the question, so the usm-agent call is unchanged.
// Runs the agent as the signed-in person (usm-agent sync mode). Staff only. When the agent is off,
// over budget or not set up, answers { off: true, reason } so the page can say so.
export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  const mode: AskMode = b.mode === 'notes' ? 'notes' : 'ask';
  const conv = conversationId(b.conversation);
  if (!conv) return badRequest('Missing conversation');
  const built = buildQuestion(mode, b.question, safePage(b.page), b.context);
  if (!built.ok) return badRequest(built.error);

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // usm-agent accepts the project's secret key (sb_secret_...), not the legacy service_role JWT.
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return NextResponse.json({ off: true, reason: 'not_configured' });

  try {
    const res = await fetch(base.replace(/\/$/, '') + '/functions/v1/usm-agent', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'sync', trigger: 'portal', channel: 'portal', threadTs: `${ctx.userId}:${conv}`, profileId: ctx.userId, question: built.question }),
      signal: AbortSignal.timeout(118_000),
      cache: 'no-store',
    });
    if (res.status === 409 || res.status === 404) {
      const j = await res.json().catch(() => ({}));
      return NextResponse.json({ off: true, reason: j.reason ?? 'not_managed' });
    }
    if (!res.ok) return NextResponse.json({ error: 'The agent could not answer right now.' }, { status: 502 });
    const j = await res.json();
    return NextResponse.json({
      status: j.status, text: j.text ?? '', tool_calls: j.tool_calls ?? 0, approvals: j.approvals ?? 0,
      dashboards: Array.isArray(j.dashboards) ? j.dashboards.filter((d: unknown) => typeof d === 'string') : [],
    });
  } catch {
    return NextResponse.json({ error: 'The agent took too long. Try a narrower question.' }, { status: 504 });
  }
}
