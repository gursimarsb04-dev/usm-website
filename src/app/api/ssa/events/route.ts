import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { parseEventBody } from '@/lib/ssa-events';

export const dynamic = 'force-dynamic';

const COLUMNS = 'id, title, description, starts_at, ends_at, location, registration_url, type, status, created_at';

export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const { data, error: dbErr } = await leader.sb
    .from('events')
    .select(COLUMNS)
    .eq('ssa_id', leader.ssa.id)
    .order('starts_at', { ascending: false });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const parsed = parseEventBody(await req.json().catch(() => ({})));
  if ('error' in parsed) return badRequest(parsed.error);
  const { data, error: dbErr } = await leader.sb
    .from('events')
    .insert({ ...parsed.values, ssa_id: leader.ssa.id, created_by: leader.userId })
    .select(COLUMNS)
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}

export async function PATCH(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const id = str(body.id, 64);
  if (!id) return badRequest('Missing event id');
  const parsed = parseEventBody(body);
  if ('error' in parsed) return badRequest(parsed.error);
  const { data, error: dbErr } = await leader.sb
    .from('events')
    .update(parsed.values)
    .eq('id', id)
    .eq('ssa_id', leader.ssa.id)
    .select(COLUMNS);
  if (dbErr) return badRequest(dbErr.message);
  if (!data?.length) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  return NextResponse.json(data[0]);
}

export async function DELETE(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const id = str(new URL(req.url).searchParams.get('id'), 64);
  if (!id) return badRequest('Missing event id');
  const { data, error: dbErr } = await leader.sb
    .from('events')
    .delete()
    .eq('id', id)
    .eq('ssa_id', leader.ssa.id)
    .select('id');
  if (dbErr) return badRequest(dbErr.message);
  if (!data?.length) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
