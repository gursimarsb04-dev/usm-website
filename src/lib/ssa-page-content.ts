// Leader-editable landing page fields (table `chapter_page_content`) and the
// sanitizers shared by the content API, the page-update proposal API, and the
// public /ssa/[slug] page. Client-safe (no server imports); the DB read lives
// in ssa-page-content-server.ts.
//
// Privacy rule: leaders are NAMES ONLY (plus an optional role). Nothing here
// ever stores or renders a phone number, email, or address for a person.

export type Leader = { name: string; role?: string };

export const SOCIAL_KEYS = ['instagram', 'facebook', 'linkedin', 'youtube', 'tiktok', 'x', 'discord', 'website', 'linktree'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type Socials = Partial<Record<SocialKey, string>>;

export type ChapterPageContent = {
  about: string | null;
  leaders: Leader[];
  socials: Socials;
  join_url: string | null;
};

export const EMPTY_PAGE_CONTENT: ChapterPageContent = { about: null, leaders: [], socials: {}, join_url: null };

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

export function normalizePageContent(row: Record<string, unknown> | null | undefined): ChapterPageContent {
  if (!row) return EMPTY_PAGE_CONTENT;
  return {
    about: typeof row.about === 'string' && row.about.trim() ? row.about : null,
    leaders: sanitizeLeaders(row.leaders),
    socials: sanitizeSocials(row.socials),
    join_url: sanitizeUrl(row.join_url),
  };
}
