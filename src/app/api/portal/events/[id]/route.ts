import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getChapterSsaId } from '@/lib/portal-session';

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const ssaId = (await getChapterSsaId());
  if (!ssaId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const { error } = await supabaseAdmin()
    .from('events')
    .delete()
    .eq('id', params.id)
    .eq('ssa_id', ssaId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
