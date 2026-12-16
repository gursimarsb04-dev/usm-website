import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/supabase-config';
import { canAccessPortal, homePathForRole, normalizeRole } from '@/lib/roles';

// Protect the unified /portal. Legacy /dashboard and /ssa leader routes redirect
// via next.config; public /ssas/[slug] is not matched here.
export const config = {
  matcher: ['/portal', '/portal/:path*', '/dashboard/:path*', '/ssa', '/ssa/:path*'],
};

const LEGACY_SSA_PORTAL = new Set(['help', 'events', 'content', 'ai']);

function isLegacySsaPortal(pathname: string) {
  if (pathname === '/ssa') return true;
  const seg = pathname.split('/')[2];
  return Boolean(seg && LEGACY_SSA_PORTAL.has(seg));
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

  // Public chapter landings formerly at /ssa/<slug> — pass through so the page
  // can issue a permanent redirect to /ssas/<slug>.
  if (path.startsWith('/ssa/') && !isLegacySsaPortal(path)) {
    return NextResponse.next();
  }

  // Map legacy dashboard / SSA portal paths to /portal (auth still required).
  let portalPath = path;
  if (path === '/dashboard' || path.startsWith('/dashboard/')) {
    const map: Record<string, string> = {
      '/dashboard': '/portal/inbox',
      '/dashboard/grants': '/portal/grants',
      '/dashboard/projects': '/portal/projects',
      '/dashboard/chapters': '/portal/chapters',
      '/dashboard/ai': '/portal/review',
      '/dashboard/email': '/portal/settings',
      '/dashboard/ads': '/portal/settings',
      '/dashboard/donors': '/portal/settings',
    };
    if (path.startsWith('/dashboard/grants/')) {
      portalPath = path.replace('/dashboard/grants/', '/portal/grants/');
    } else {
      portalPath = map[path] ?? '/portal/inbox';
    }
  } else if (isLegacySsaPortal(path)) {
    const map: Record<string, string> = {
      '/ssa': '/portal/chapter',
      '/ssa/help': '/portal/chapter/help',
      '/ssa/events': '/portal/chapter/events',
      '/ssa/content': '/portal/chapter/my-page',
      '/ssa/ai': '/portal/chapter/ask',
    };
    portalPath = map[path] ?? '/portal/chapter';
  }

  // Skip auth gate for the old PIN login page — it redirects to /login in-app.
  if (path === '/portal/login') return NextResponse.next();

  const url = getSupabaseUrl();
  const anon = getSupabaseAnonKey();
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
    if (!data.user) return redirectTo(req, '/login', { next: portalPath });

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();
    const role = normalizeRole((profile as any)?.role);

    if (!canAccessPortal(role)) return redirectTo(req, homePathForRole(role));

    // Rewrite legacy URLs to the new portal without a second hop when possible.
    if (portalPath !== path) return redirectTo(req, portalPath);

    return res;
  } catch {
    return redirectTo(req, '/login', { notice: 'unavailable' });
  }
}
