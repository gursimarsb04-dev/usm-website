import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/supabase-config';
import { canAccessPortal, homePathForRole, normalizeRole } from '@/lib/roles';
import {
  getChapterSubdomain,
  requestHost,
  shouldSkipSubdomainRewrite,
} from '@/lib/subdomain';

// Portal auth + chapter subdomain rewrites.
// Subdomain: `<handle>.unitedsikhmovement.org/` → internal `/ssas/<handle>`
// (browser URL unchanged). Portal/dashboard/ssa auth behavior is preserved.
export const config = {
  matcher: [
    '/',
    '/portal',
    '/portal/:path*',
    '/dashboard/:path*',
    '/admin',
    '/admin/:path*',
    '/ssa',
    '/ssa/:path*',
  ],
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

/** Chapter subdomain → rewrite `/` to `/ssas/<handle>`. Returns null when N/A. */
function maybeChapterSubdomainRewrite(req: NextRequest): NextResponse | null {
  const path = req.nextUrl.pathname;
  if (path !== '/') return null;
  if (shouldSkipSubdomainRewrite(path)) return null;

  const host = requestHost(req.headers);
  const sub = getChapterSubdomain(host);
  if (!sub) return null;

  const url = req.nextUrl.clone();
  url.pathname = `/ssas/${sub}`;
  return NextResponse.rewrite(url);
}

export async function middleware(req: NextRequest) {
  // ── 1. Chapter subdomain rewrite (no DB) ──
  const rewritten = maybeChapterSubdomainRewrite(req);
  if (rewritten) return rewritten;

  const path = req.nextUrl.pathname;

  // Non-portal paths that only exist in the matcher for subdomain handling.
  if (path === '/') return NextResponse.next();

  // Public chapter landings formerly at /ssa/<slug> — pass through so the page
  // can issue a permanent redirect to /ssas/<slug>.
  if (path.startsWith('/ssa/') && !isLegacySsaPortal(path)) {
    return NextResponse.next();
  }

  // Map legacy dashboard / SSA portal / admin paths to /portal (auth still required).
  // The PIN and username/password logins are retired; every area uses the magic-link session.
  let portalPath = path;
  if (path === '/admin' || path.startsWith('/admin/')) {
    const rest = path.replace(/^\/admin(\/dashboard)?/, '');
    portalPath = rest.startsWith('/login') || rest.startsWith('/logout') ? '/portal' : '/portal/admin' + rest;
  } else if (path === '/portal/dashboard' || path.startsWith('/portal/dashboard/')) {
    const map: Record<string, string> = {
      '/portal/dashboard': '/portal/chapter',
      '/portal/dashboard/email': '/portal/chapter/email',
      '/portal/dashboard/wrapped': '/portal/chapter/wrapped',
      '/portal/dashboard/events': '/portal/chapter/events',
      '/portal/dashboard/page-editor': '/portal/chapter/my-page',
      '/portal/dashboard/requests': '/portal/chapter/help',
      '/portal/dashboard/resources': '/portal/chapter/resources',
    };
    portalPath = map[path] ?? '/portal/chapter';
  } else if (path === '/dashboard' || path.startsWith('/dashboard/')) {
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
  if (!url || !anon) return redirectTo(req, '/login', { notice: 'not_configured', next: portalPath });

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
