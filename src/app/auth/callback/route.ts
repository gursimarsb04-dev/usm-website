import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import { normalizeRole, homePathForRole } from '@/lib/roles';

export const dynamic = 'force-dynamic';

function safeNext(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  if (value.startsWith('/login') || value.startsWith('/auth/')) return null;
  return value;
}

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const fail = () => NextResponse.redirect(`${origin}/login?error=callback`);

  if (!isSupabaseConfigured()) return NextResponse.redirect(`${origin}/login?notice=not_configured`);

  const code = searchParams.get('code');
  if (!code) return fail();

  try {
    const sb = supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return fail();

    const { data: userData } = await sb.auth.getUser();
    let role = normalizeRole(null);
    if (userData.user) {
      const { data: profile } = await sb
        .from('profiles')
        .select('role')
        .eq('id', userData.user.id)
        .maybeSingle();
      role = normalizeRole((profile as any)?.role);
    }

    const dest = safeNext(searchParams.get('next')) ?? homePathForRole(role);
    return NextResponse.redirect(`${origin}${dest}`);
  } catch {
    return fail();
  }
}
