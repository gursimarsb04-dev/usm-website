// Leader-editable landing page fields (table `chapter_page_content`) and the
// sanitizers shared by the content API, the page-update proposal API, and the
// public /ssas/[slug] page. Client-safe (no server imports); the DB read lives
// in ssa-page-content-server.ts.
//
// Privacy rule: leaders are NAMES ONLY (plus an optional role). Nothing here
// ever stores or renders a phone number, email, or address for a person.

import { sanitizeSubdomain } from '@/lib/subdomain';

export type Leader = { name: string; role?: string };

export const SOCIAL_KEYS = ['instagram', 'facebook', 'linkedin', 'youtube', 'tiktok', 'x', 'discord', 'website', 'linktree'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type Socials = Partial<Record<SocialKey, string>>;

export type ChapterPageContent = {
  about: string | null;
  leaders: Leader[];
  socials: Socials;
  join_url: string | null;
  tagline: string | null;
  welcome_text: string | null;
  meets_when: string | null;
  meets_where: string | null;
  logo_url: string | null;
  cover_photo_url: string | null;
  last_confirmed_at: string | null;
  /** Custom host handle: `<subdomain>.unitedsikhmovement.org`. */
  subdomain: string | null;
};

export const EMPTY_PAGE_CONTENT: ChapterPageContent = {
  about: null,
  leaders: [],
  socials: {},
  join_url: null,
  tagline: null,
  welcome_text: null,
  meets_when: null,
  meets_where: null,
  logo_url: null,
  cover_photo_url: null,
  last_confirmed_at: null,
  subdomain: null,
};

const LOOKS_LIKE_CONTACT = /@|\d{6,}|https?:\/\//;

export function sanitizeLeaders(input: unknown): Leader[] {
  if (!Array.isArray(input)) return [];
  const out: Leader[] = [];
  for (const raw of input.slice(0, 30)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : '';
    if (!name || LOOKS_LIKE_CONTACT.test(name)) continue;
    const role = typeof r.role === 'string' ? r.role.trim().slice(0, 60) : '';
    out.push(role && !LOOKS_LIKE_CONTACT.test(role) ? { name, role } : { name });
  }
  return out;
}

/** https URL or null. Bare domains get https:// prepended. */
export function sanitizeUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function sanitizeSocials(input: unknown): Socials {
  const out: Socials = {};
  if (!input || typeof input !== 'object') return out;
  const src = input as Record<string, unknown>;
  for (const key of SOCIAL_KEYS) {
    const v = src[key];
    if (typeof v !== 'string' || !v.trim()) continue;
    if (key === 'instagram' && /^@?[A-Za-z0-9._]{1,30}$/.test(v.trim())) {
      out.instagram = `https://www.instagram.com/${v.trim().replace(/^@/, '')}/`;
      continue;
    }
    const url = sanitizeUrl(v);
    if (url) out[key] = url;
  }
  return out;
}

function textField(row: Record<string, unknown>, key: string, max = 2000): string | null {
  const v = row[key];
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t || null;
}

export function normalizePageContent(row: Record<string, unknown> | null | undefined): ChapterPageContent {
  if (!row) return EMPTY_PAGE_CONTENT;
  return {
    about: textField(row, 'about', 6000),
    leaders: sanitizeLeaders(row.leaders),
    socials: sanitizeSocials(row.socials),
    join_url: sanitizeUrl(row.join_url),
    tagline: textField(row, 'tagline', 160),
    welcome_text: textField(row, 'welcome_text', 2000),
    meets_when: textField(row, 'meets_when', 200),
    meets_where: textField(row, 'meets_where', 200),
    logo_url: sanitizeUrl(row.logo_url),
    cover_photo_url: sanitizeUrl(row.cover_photo_url),
    last_confirmed_at: typeof row.last_confirmed_at === 'string' ? row.last_confirmed_at : null,
    subdomain: sanitizeSubdomain(row.subdomain),
  };
}
