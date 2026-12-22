import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getChapterSsaId } from '@/lib/portal-session';

const getSSAId = getChapterSsaId;

export async function GET() {
  const ssaId = (await getSSAId());
  if (!ssaId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const { data } = await supabaseAdmin()
    .from('support_requests')
    .select('*')
    .eq('ssa_id', ssaId)
    .order('created_at', { ascending: false });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const ssaId = (await getSSAId());
  if (!ssaId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const body = await req.json();
  const { error } = await supabaseAdmin()
    .from('support_requests')
    .insert({ ...body, ssa_id: ssaId });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
