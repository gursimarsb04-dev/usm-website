import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/supabase-config';
import { canAccessDashboard, canAccessSsaHome, homePathForRole, normalizeRole } from '@/lib/roles';

// Protect /dashboard/** and SSA leader portal routes. Public chapter landings
// at /ssa/[slug] are matched then immediately passed through when the segment
// is not a known portal page.
export const config = {
  matcher: ['/dashboard/:path*', '/ssa', '/ssa/:path*'],
};

const SSA_PORTAL = new Set(['help', 'events', 'content', 'ai']);

function isSsaPortalPath(pathname: string) {
  if (pathname === '/ssa') return true;
  const seg = pathname.split('/')[2];
  return Boolean(seg && SSA_PORTAL.has(seg));
}

function redirectTo(req: NextRequest, path: string, params?: Record<string, string>) {
  const url = req.nextUrl.clone();
  url.pathname = path;
  url.search = '';
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  return NextResponse.redirect(url);
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // Public chapter pages: /ssa/<slug>
  if (path.startsWith('/ssa/') && !isSsaPortalPath(path)) {
    return NextResponse.next();
  }

  const url = getSupabaseUrl();
  const anon = getSupabaseAnonKey();

  // Without Supabase there is no way to authenticate, so send people to the
  // login page, which explains that sign-in isn't set up yet.
  if (!url || !anon) return redirectTo(req, '/login', { notice: 'not_configured' });

  try {
    let res = NextResponse.next({ request: req });
    const supabase = createServerClient(url, anon, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (cs: { name: string; value: string; options?: any }[]) => {
          cs.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          cs.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    });

    const { data } = await supabase.auth.getUser();
    if (!data.user) return redirectTo(req, '/login', { next: path });

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();
    const role = normalizeRole((profile as any)?.role);

    const allowed = path.startsWith('/dashboard') ? canAccessDashboard(role) : canAccessSsaHome(role);
    if (!allowed) return redirectTo(req, homePathForRole(role));

    return res;
  } catch {
    return redirectTo(req, '/login', { notice: 'unavailable' });
  }
}
