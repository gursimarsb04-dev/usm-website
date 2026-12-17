import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { isSupabaseConfigured } from '@/lib/supabase-config';

async function signOut(req: Request) {
  if (isSupabaseConfigured()) {
    try {
      await supabaseServer().auth.signOut();
    } catch {}
  }
  return NextResponse.redirect(new URL('/', req.url), { status: 303 });
}

export const POST = signOut;
export const GET = signOut;
