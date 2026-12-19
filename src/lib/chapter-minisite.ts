// Chapter mini-site: the branded multi-section layout for /ssas/[slug].
// Piloted on a few chapters before rolling out to the whole roster; every
// other chapter keeps the link-in-bio stack.
import { berkeley } from '@/content/chapters/berkeley';
import { gwu } from '@/content/chapters/gwu';
import { NETWORK, networkContent } from '@/content/chapters/network';

export type Pillar = 'sikhi' | 'professional' | 'community';

/**
 * Hand-curated content for one chapter's mini-site, sourced from the USM
 * Second Brain (Notion). Every field is optional: sections with no data are
 * hidden rather than filled with placeholder copy. People are never named
 * here; the board comes from leader-confirmed portal data only.
 */
export type ChapterMinisiteContent = {
  /** One-line hook for the hero, e.g. the chapter's legacy. */
  legacy?: string;
  /** Longer story for "Our story", quoted or written from sourced facts. */
  story?: { text: string; source?: { label: string; href: string } };
  /** Social proof strip. Keep each value short ("45–50", "2022"). */
  stats?: { value: string; label: string }[];
  /** Flagship event card. Hidden after `end` (or `start` when no end). */
  spotlight?: {
    eyebrow: string;
    title: string;
    start: string; // YYYY-MM-DD
    end?: string;
    location?: string;
    blurb?: string;
    cta?: { label: string; href: string };
    note?: string;
  };
  /** "What we do" cards in USM's three pillars. */
  pillars?: { pillar: Pillar; title: string; body: string }[];
  /** Milestones, oldest first. */
  timeline?: { year: string; text: string }[];
  /** Notable past events, newest first. */
  pastEvents?: { title: string; when: string; note?: string; href?: string }[];
  /** Photos shown on the page (local /public paths or verified URLs). */
  photos?: { src: string; alt: string; caption?: string }[];
  /** Full albums to link out to. */
  albums?: { title: string; count?: number; href: string; /** The album's own cover image, as set on Flickr. */ cover?: string }[];
  /** Cover image for the hero, used when the leader has not set cover_photo_url. */
  coverImage?: string;
  /** Recurring gathering shown in "What's next" when no meets_when is set. */
  recurring?: { when: string; where?: string };
};

/** Hand-written chapter files; they override the generated network data. */
const CURATED: Record<string, ChapterMinisiteContent> = { berkeley, gwu };

export const MINISITE_SLUGS = new Set([...Object.keys(NETWORK), ...Object.keys(CURATED)]);

export function isMinisite(slug: string): boolean {
  return MINISITE_SLUGS.has(slug);
}

export function minisiteContent(slug: string): ChapterMinisiteContent {
  return { ...(networkContent(slug) ?? {}), ...(CURATED[slug] ?? {}) };
}

/** Is a spotlight still upcoming or running on `now`? */
export function spotlightActive(s: NonNullable<ChapterMinisiteContent['spotlight']>, now = new Date()): boolean {
  const last = new Date(`${s.end ?? s.start}T23:59:59-08:00`);
  return now <= last;
}
