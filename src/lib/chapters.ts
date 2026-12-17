// Chapter (SSA) data for the /ssas/[slug] landing pages and the /ssas map.
//
// Sources, merged per chapter:
//  1. Supabase `ssas`: the row (any status). Claimed chapters (status "live")
//     contribute meeting time, description, board flag, etc.
//  2. Supabase `chapter_page_content`: leader-edited about / join / socials /
//     leaders / tagline / welcome / meets — published immediately.
//  3. The static roster (ssa-fallback.ts): name, school, city, coordinates.
//  4. Instagram research (ssa-instagram.ts): display name, bio, confidence.
//  5. Public research (ssa-research.ts): sourced descriptions, facts, links.
//
// Privacy: public pages never render personal phones, emails, or street
// addresses. Organization emails may still exist in research for indexability
// checks but are not shown in the UI.
import { supabasePublic } from '@/lib/supabase-public';
import { SSA_PUBLIC_COLUMNS } from '@/lib/ssa-columns';
import { ssaFallbacks } from '@/lib/ssa-fallback';
import { chapterInstagram } from '@/lib/ssa-instagram';
import { chapterResearch, type ChapterResearch } from '@/lib/ssa-research';
import { getChapterPageContent } from '@/lib/ssa-page-content-server';
import {
  EMPTY_PAGE_CONTENT,
  normalizePageContent,
  type ChapterPageContent,
  type Leader,
  type Socials,
} from '@/lib/ssa-page-content';
import { CHAPTER_SHORT_HANDLES, canonicalChapterSlug } from '@/lib/subdomain';
import type { SSA } from '@/lib/types';

/**
 * Switch for chapter profile pictures from Instagram research. Leave false
 * until chapters have given permission. Leader-set logo_url always shows.
 */
export const CHAPTER_IMAGES_ENABLED = false;

export type Chapter = {
  /** Supabase id, or the slug for roster-only chapters. */
  id: string;
  slug: string;
  /** Name on the USM roster. */
  usmName: string;
  /** Heading name: the Instagram display name when verified, else usmName. */
  displayName: string;
  school: string;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Only set when it is safe to link (see rules above). */
  instagram: { handle: string; url: string } | null;
  /** Official page that lists this Instagram account, when there is one. */
  instagramSource: { sourceLabel: string; sourceUrl: string } | null;
  /** Sourced public information (verbatim quotes, facts, links, org email). */
  research: Pick<ChapterResearch, 'about' | 'facts' | 'links' | 'email'>;
  /** Instagram bio, quoted exactly. Only from verified accounts. */
  bio: string | null;
  bioPulledOn: string | null;
  /** Claimed by the chapter: its own details are present below. */
  claimed: boolean;
  /** Merged public page fields (chapter_page_content + claimed ssas row). */
  details: {
    tagline: string | null;
    description: string | null;
    about: string | null;
    welcome_text: string | null;
    meets_when: string | null;
    meets_where: string | null;
    founded_year: number | null;
    joining_instructions: string | null;
    join_url: string | null;
    socials: Socials;
    board_members: Leader[];
    leaders_confirmed: boolean;
    cover_photo_url: string | null;
    logo_url: string | null;
    programs_content: string | null;
    last_confirmed_at: string | null;
    /** Custom or short-handle host segment when available. */
    subdomain: string | null;
  };
  image: string | null;
  initials: string;
  indexable: boolean;
};

const GENERIC_WORDS = new Set(['university', 'college', 'state', 'the', 'of', 'at', 'and', 'uc', 'csu', 'suny', 'school', 'secondary', 'high']);

/** "UC Los Angeles" -> "UCLA", "San Jose State University" -> "SJSU". Max 4 letters. */
export function schoolInitials(school: string): string {
  const caps = school.replace(/[^A-Z]/g, '');
  if (caps.length >= 2) return caps.slice(0, 4);
  return school
    .split(/\s+/)
    .filter((w) => w && !['of', 'at', 'the', 'and', '&'].includes(w.toLowerCase()))
    .map((w) => w[0].toUpperCase())
    .join('')
    .slice(0, 4);
}

/** Does the display name already say which school this is? */
function namesSchool(displayName: string, school: string): boolean {
  const d = displayName.toLowerCase();
  if (d.includes(school.toLowerCase())) return true;
  const initials = schoolInitials(school);
  if (initials.length >= 3 && new RegExp(`\\b${initials}\\b`, 'i').test(displayName)) return true;
  return school
    .split(/[\s,&]+/)
    .filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w.toLowerCase()))
    .some((w) => d.includes(w.toLowerCase()));
}

/** H1 per spec ("<Display name> at <School>"), without repeating the school. */
export function chapterHeading(c: Chapter): string {
  return namesSchool(c.displayName, c.school) ? c.displayName : `${c.displayName} at ${c.school}`;
}

/**
 * The Instagram handle that may be shown for a chapter anywhere on the site,
 * or null. Used by the chapter page and the /ssas map.
 */
export function safeInstagramHandle(slug: string, handleFromData: string | null | undefined, claimed: boolean): string | null {
  const research = chapterInstagram[slug];
  if (research?.confidence === 'low') return null; // e.g. harvard: account looks unrelated
  const own = handleFromData?.replace(/^@/, '').trim() || null;
  if (claimed && own) return own; // the chapter entered it itself
  if (research?.confidence === 'high' && research.handle) return research.handle;
  if (research?.handle && chapterResearch[slug]?.instagramVerifiedBy) return research.handle; // listed on an official campus page
  return null;
}

/** Roster fix-ups confirmed by the school's own site (e.g. notre-dame). */
export function correctedSSA<T extends Pick<SSA, 'slug' | 'school' | 'city' | 'state' | 'latitude' | 'longitude'>>(s: T): T {
  const fix = chapterResearch[s.slug]?.correction;
  if (!fix) return s;
  return {
    ...s,
    school: fix.school,
    city: fix.city ?? s.city,
    state: fix.state ?? s.state,
    latitude: fix.latitude ?? s.latitude,
    longitude: fix.longitude ?? s.longitude,
  };
}

function handleFromSocials(socials: Socials): string | null {
  const raw = socials.instagram;
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const part = u.pathname.replace(/\//g, '').trim();
    return part || null;
  } catch {
    return null;
  }
}

function build(row: SSA | null, fb: SSA | undefined, slug: string, page: ChapterPageContent): Chapter | null {
  const raw = row ?? fb;
  if (!raw) return null;
  const base = correctedSSA(raw);
  const pub = chapterResearch[slug];
  const claimed = row?.status === 'live';
  const research = chapterInstagram[slug];
  const leadersConfirmed = Boolean(row?.leaders_confirmed);

  const handle =
    safeInstagramHandle(slug, claimed ? row?.instagram_handle : fb?.instagram_handle ?? row?.instagram_handle, claimed) ||
    (claimed ? handleFromSocials(page.socials) : null);
  const verifiedResearch = research?.confidence === 'high';
  const bio = verifiedResearch ? research.bio : null;

  const pageLeaders = page.leaders;
  const rowLeaders = (row?.board_members ?? []).map((b) => ({ name: b.name, role: b.role || undefined }));
  const leaders = pageLeaders.length > 0 ? pageLeaders : rowLeaders;

  const tagline = page.tagline || (claimed ? row?.tagline ?? null : null);
  const about = page.about;
  const description = claimed ? row?.description ?? null : null;
  const meets_when = page.meets_when || (claimed ? row?.meets_when ?? null : null);
  const meets_where = page.meets_where || (claimed ? row?.meets_where ?? null : null);
  const cover_photo_url = page.cover_photo_url || (claimed ? row?.cover_photo_url ?? null : null);
  const logo_url = page.logo_url;
  const join_url = page.join_url;
  const joining_instructions = claimed ? row?.joining_instructions ?? null : null;

  const hasUsmDetails = !!(tagline || about || description || meets_when || meets_where || (claimed && row?.founded_year) || join_url);

  const school = base.school;
  const logoOrResearch = logo_url || (CHAPTER_IMAGES_ENABLED ? research?.image ?? null : null);

  return {
    id: row?.id ?? base.id,
    slug,
    usmName: base.name,
    displayName: (verifiedResearch && research.displayName) || base.name,
    school,
    city: base.city ?? fb?.city ?? null,
    state: base.state ?? fb?.state ?? null,
    latitude: base.latitude ?? fb?.latitude ?? null,
    longitude: base.longitude ?? fb?.longitude ?? null,
    instagram: handle ? { handle, url: `https://www.instagram.com/${handle}/` } : null,
    instagramSource: handle && pub?.instagramVerifiedBy?.handle === handle.toLowerCase() ? pub.instagramVerifiedBy : null,
    research: { about: pub?.about ?? [], facts: pub?.facts ?? [], links: pub?.links ?? [], email: pub?.email ?? null },
    bio,
    bioPulledOn: bio ? research?.pulledOn ?? null : null,
    claimed,
    details: {
      tagline,
      description,
      about,
      welcome_text: page.welcome_text,
      meets_when,
      meets_where,
      founded_year: claimed ? row?.founded_year ?? null : null,
      joining_instructions,
      join_url,
      socials: page.socials,
      // Names only when the chapter explicitly opted in.
      board_members: leadersConfirmed ? leaders : [],
      leaders_confirmed: leadersConfirmed,
      cover_photo_url,
      logo_url,
      programs_content: claimed ? row?.programs_content ?? null : null,
      last_confirmed_at: page.last_confirmed_at,
      subdomain:
        page.subdomain ||
        Object.entries(CHAPTER_SHORT_HANDLES).find(([, s]) => s === slug)?.[0] ||
        null,
    },
    image: logoOrResearch,
    initials: schoolInitials(school),
    // Same reachability rule as before (email may count without being shown).
    indexable:
      (!!bio || hasUsmDetails || (pub?.about.length ?? 0) > 0) &&
      (!!handle || !!pub?.email || !!join_url || !!(claimed && row?.contact_email) || (pub?.links.length ?? 0) > 0 || Object.keys(page.socials).length > 0),
  };
}

async function fetchSsaBySlug(slug: string): Promise<SSA | null> {
  try {
    const { data } = await supabasePublic().from('ssas').select(SSA_PUBLIC_COLUMNS).eq('slug', slug).maybeSingle();
    if (data && (data as unknown as SSA).status !== 'inactive') return data as unknown as SSA;
  } catch {}
  return null;
}

/**
 * Resolve a chapter by:
 *  (a) exact SSA slug,
 *  (b) short-handle map (e.g. rusikh → rutgers-nb),
 *  (c) chapter_page_content.subdomain when configured in Supabase.
 * Middleware rewrites subdomain hosts to /ssas/<handle> with no DB call;
 * this loader does the handle → chapter resolution.
 */
export async function getChapter(param: string): Promise<Chapter | null> {
  const handle = param.trim().toLowerCase();
  if (!handle) return null;

  const mappedSlug = canonicalChapterSlug(handle);

  // (a)+(b) exact slug or short-handle → canonical slug
  let row = await fetchSsaBySlug(mappedSlug);
  let slug = mappedSlug;

  // (c) DB subdomain column (when the param is a custom handle, not a slug)
  if (!row && handle !== mappedSlug) {
    // already tried mapped slug; fall through to subdomain lookup
  }
  if (!row) {
    try {
      const { data: pageRow } = await supabasePublic()
        .from('chapter_page_content')
        .select('ssa_id, subdomain')
        .eq('subdomain', handle)
        .maybeSingle();
      if (pageRow?.ssa_id) {
        const { data } = await supabasePublic()
          .from('ssas')
          .select(SSA_PUBLIC_COLUMNS)
          .eq('id', pageRow.ssa_id)
          .maybeSingle();
        if (data && (data as unknown as SSA).status !== 'inactive') {
          row = data as unknown as SSA;
          slug = row.slug;
        }
      }
    } catch {}
  }

  // Also try the raw handle as a slug when the short-handle map remapped it
  // but the mapped chapter wasn't found (unlikely) — already covered by mappedSlug.
  if (!row && mappedSlug !== handle) {
    row = await fetchSsaBySlug(handle);
    if (row) slug = handle;
  }

  const fb = ssaFallbacks.find((f) => f.slug === slug) ?? ssaFallbacks.find((f) => f.slug === handle);
  if (!row && !fb) return null;

  const page = row?.id ? await getChapterPageContent(row.id) : EMPTY_PAGE_CONTENT;
  return build(row, fb, row?.slug ?? fb!.slug, page);
}

/** Every chapter on the roster (for the sitemap and nearby-chapter lookups). */
export async function getAllChapters(): Promise<Chapter[]> {
  let rows: SSA[] = [];
  const pageBySsa = new Map<string, ChapterPageContent>();
  try {
    const { data } = await supabasePublic().from('ssas').select(SSA_PUBLIC_COLUMNS).neq('status', 'inactive');
    rows = (data as unknown as SSA[]) ?? [];
    const ids = rows.map((r) => r.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (ids.length) {
      const { data: pages } = await supabasePublic().from('chapter_page_content').select('*').in('ssa_id', ids);
      for (const p of pages ?? []) {
        pageBySsa.set((p as { ssa_id: string }).ssa_id, normalizePageContent(p as Record<string, unknown>));
      }
    }
  } catch {}
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const slugs = new Set([...ssaFallbacks.map((f) => f.slug), ...rows.map((r) => r.slug)]);
  return Array.from(slugs)
    .map((slug) => {
      const row = bySlug.get(slug) ?? null;
      const page = row ? pageBySsa.get(row.id) ?? EMPTY_PAGE_CONTENT : EMPTY_PAGE_CONTENT;
      return build(row, ssaFallbacks.find((f) => f.slug === slug), slug, page);
    })
    .filter(Boolean) as Chapter[];
}

function km(a: Chapter, b: Chapter): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude! - a.latitude!);
  const dLng = toRad(b.longitude! - a.longitude!);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude!)) * Math.cos(toRad(b.latitude!)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * The 3 to 5 closest other chapters, by the roster's city coordinates. Up to 5
 * within 500 km; if fewer than 3 are that close, the 3 nearest regardless.
 */
export function nearbyChapters(chapter: Chapter, all: Chapter[]): Chapter[] {
  if (chapter.latitude == null || chapter.longitude == null) return [];
  const ranked = all
    .filter((c) => c.slug !== chapter.slug && c.latitude != null && c.longitude != null)
    .map((c) => ({ c, d: km(chapter, c) }))
    .sort((x, y) => x.d - y.d);
  const close = ranked.filter((r) => r.d <= 500).slice(0, 5);
  return (close.length >= 3 ? close : ranked.slice(0, 3)).map((r) => r.c);
}
