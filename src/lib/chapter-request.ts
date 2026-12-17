import { headers } from 'next/headers';
import { getChapterSubdomain, mainSiteOrigin, mainSiteUrl, requestHost } from '@/lib/subdomain';

/**
 * When the chapter page is served on a chapter subdomain, return the main USM
 * origin so header/footer links escape the subdomain. On the main site or
 * Vercel preview hosts, return null (use relative links).
 */
export function mainOriginForChapterRequest(): string | null {
  const host = requestHost(headers());
  if (!getChapterSubdomain(host)) return null;
  return mainSiteOrigin();
}

/** Absolute-on-subdomain, relative otherwise. */
export function usmHref(path: string, mainOrigin: string | null): string {
  if (!mainOrigin) return path.startsWith('/') ? path : `/${path}`;
  return mainSiteUrl(path);
}
