import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getChapterSsaId } from '@/lib/portal-session';

export async function POST(req: Request) {
  const ssaId = (await getChapterSsaId());
  if (!ssaId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const { filename } = await req.json();
  const path = `${ssaId}/wrapped/${Date.now()}-${filename}`;
  const { data, error } = await supabaseAdmin()
    .storage
    .from('ssa-photos')
    .createSignedUploadUrl(path);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ signedUrl: data.signedUrl, path, token: data.token });
}
