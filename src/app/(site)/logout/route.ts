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

// Only POST signs out. A GET can come from link prefetching or a crawler, so it never ends a session.
export const POST = signOut;
export function GET(req: Request) {
  return NextResponse.redirect(new URL('/portal', req.url), { status: 303 });
}
