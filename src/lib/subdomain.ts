// Chapter subdomain helpers — shared by middleware (Edge), public pages, and
// the portal editor. Middleware never hits the DB: it rewrites
// `<handle>.unitedsikhmovement.org/` → `/ssas/<handle>`, and getChapter()
// resolves handle → canonical slug (short-handle map or chapter_page_content).

import { SITE_URL } from '@/lib/site';

export const ROOT_DOMAIN = (process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'unitedsikhmovement.org').replace(/^\.+|\.+$/g, '');

/** Subdomains that must never be treated as chapter handles. */
export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'api',
  'portal',
  'admin',
  'mail',
  'staging',
  'dev',
  'preview',
  'docs',
  'blog',
  'status',
  'cdn',
  'static',
  'assets',
  'auth',
  'login',
  'usm',
]);

/**
 * Zero-DB short handles → canonical SSA slug. Middleware rewrites to
 * `/ssas/<handle>`; getChapter maps the handle before loading the chapter.
 */
export const CHAPTER_SHORT_HANDLES: Record<string, string> = {
  rusikh: 'rutgers-nb',
};

const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Lowercase alphanumeric + hyphens, 2–63 chars, no leading/trailing hyphen. */
export function isValidSubdomain(value: string): boolean {
  if (!value || value.length < 2 || value.length > 63) return false;
  if (!SUBDOMAIN_RE.test(value)) return false;
  if (RESERVED_SUBDOMAINS.has(value)) return false;
  return true;
}

/** Normalize user input to a candidate subdomain, or null if empty/invalid chars. */
export function sanitizeSubdomain(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]?.split('.')[0] ?? '';
  if (!t) return null;
  if (!isValidSubdomain(t)) return null;
  return t;
}

/** Strip port from a Host / X-Forwarded-Host value. */
export function stripPort(host: string): string {
  // IPv6 in brackets: [::1]:3000
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    return end >= 0 ? host.slice(0, end + 1) : host;
  }
  return host.replace(/:\d+$/, '');
}

export function requestHost(headersLike: { get(name: string): string | null }): string | null {
  const raw = headersLike.get('x-forwarded-host') || headersLike.get('host');
  if (!raw) return null;
  // X-Forwarded-Host can be a comma-separated list — take the first.
  return stripPort(raw.split(',')[0]!.trim().toLowerCase());
}

/**
 * Chapter handle for this host, or null when the request is on the main site,
 * a Vercel preview/production `*.vercel.app` host, or a reserved subdomain.
 */
export function getChapterSubdomain(hostname: string | null | undefined): string | null {
  if (!hostname) return null;
  const host = stripPort(hostname.toLowerCase());

  if (host.endsWith('.vercel.app') || host === 'vercel.app') return null;
  if (host === ROOT_DOMAIN || host === `www.${ROOT_DOMAIN}`) return null;

  // Local: rusikh.localhost
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return null;
  if (host.endsWith('.localhost')) {
    const sub = host.slice(0, -'.localhost'.length);
    if (!sub || sub.includes('.')) return null;
    return isValidSubdomain(sub) ? sub : null;
  }

  // Production: rusikh.unitedsikhmovement.org
  const suffix = `.${ROOT_DOMAIN}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    if (!sub || sub.includes('.')) return null; // ignore a.b.root
    return isValidSubdomain(sub) ? sub : null;
  }

  return null;
}

/** Canonical https origin for the main USM site (no trailing slash). */
export function mainSiteOrigin(): string {
  try {
    const u = new URL(SITE_URL);
    return u.origin;
  } catch {
    return `https://${ROOT_DOMAIN}`;
  }
}

/** Absolute URL on the main USM origin. */
export function mainSiteUrl(path = '/'): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${mainSiteOrigin()}${p}`;
}

/** Public chapter URL when a subdomain/handle is known; otherwise path on the main site. */
export function chapterShareUrl(opts: { slug: string; subdomain?: string | null }): string {
  const handle =
    (opts.subdomain && isValidSubdomain(opts.subdomain) ? opts.subdomain : null) ||
    Object.entries(CHAPTER_SHORT_HANDLES).find(([, slug]) => slug === opts.slug)?.[0] ||
    null;
  if (handle) return `https://${handle}.${ROOT_DOMAIN}`;
  return mainSiteUrl(`/ssas/${opts.slug}`);
}

/** Map a URL param (slug or short handle) to the canonical SSA slug for DB lookup. */
export function canonicalChapterSlug(param: string): string {
  const key = param.trim().toLowerCase();
  return CHAPTER_SHORT_HANDLES[key] ?? key;
}

/** Paths the subdomain rewrite must never touch. */
export function shouldSkipSubdomainRewrite(pathname: string): boolean {
  if (pathname === '/ssas' || pathname.startsWith('/ssas/')) return true;
  if (pathname === '/api' || pathname.startsWith('/api/')) return true;
  if (pathname === '/portal' || pathname.startsWith('/portal/')) return true;
  if (pathname.startsWith('/_next')) return true;
  if (pathname === '/favicon.ico' || pathname === '/robots.txt' || pathname === '/sitemap.xml') return true;
  // Static files with an extension (e.g. /photos/hero.jpg, /logo.png)
  if (/\.[a-zA-Z0-9]{1,8}$/.test(pathname)) return true;
  return false;
}
