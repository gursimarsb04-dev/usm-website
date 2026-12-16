import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { stubAiReply } from '@/lib/ssa-ai';

export const dynamic = 'force-dynamic';

const COLUMNS = 'id, message, response, status, created_at';

// ai_messages RLS: a user reads their own rows and may only insert as
// themselves with status 'queued' and no response. So the thread is stored as
// one row per message, and the AI answer (response/status) is filled in later
// by the server/directors once a backend exists.
export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const { data, error: dbErr } = await leader.sb
    .from('ai_messages')
    .select(COLUMNS)
    .eq('user_id', leader.userId)
    .eq('ssa_id', leader.ssa.id)
    .order('created_at', { ascending: true })
    .limit(200);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const message = str(body.message, 4000);
  if (!message) return badRequest('Write a message first');

  const { data, error: dbErr } = await leader.sb
    .from('ai_messages')
    .insert({ ssa_id: leader.ssa.id, user_id: leader.userId, message, status: 'queued' })
    .select(COLUMNS)
    .single();
  if (dbErr) return badRequest(dbErr.message);

  // STUB: no live model. The acknowledgement is returned to the client only
  // (not persisted: the insert policy forbids a user writing `response`).
  // Replace with a real model call that writes `response`/`status` server-side.
  return NextResponse.json({ ...data, stub_reply: stubAiReply(message) });
}
