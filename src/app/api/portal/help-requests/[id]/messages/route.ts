import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director', 'sevadaar', 'ssa_leader']);
  if (error) return error;
  const { data, error: dbErr } = await portalDb()
    .from('help_request_messages')
    .select('id, request_id, author_id, body, created_at')
    .eq('request_id', params.id)
    .order('created_at', { ascending: true });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar', 'ssa_leader']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const text = str(body.body, 4000);
  if (!text) return badRequest('Message required');
  const { data, error: dbErr } = await portalDb()
    .from('help_request_messages')
    .insert({ request_id: params.id, author_id: ctx.userId, body: text })
    .select('*')
    .single();
  if (dbErr) return badRequest(dbErr.message);

  // Mirror first staff reply into director_response for older UI compatibility
  if (ctx.role !== 'ssa_leader') {
    await portalDb()
      .from('help_requests')
      .update({ director_response: text, status: 'in_progress' })
      .eq('id', params.id)
      .in('status', ['new', 'in_review']);
  }
  return NextResponse.json(data);
}
