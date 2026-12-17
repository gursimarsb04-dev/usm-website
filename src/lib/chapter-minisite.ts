// Chapter mini-site: the branded multi-section layout for /ssas/[slug].
// Piloted on a few chapters before rolling out to the whole roster; every
// other chapter keeps the link-in-bio stack.
import { gwu } from '@/content/chapters/gwu';

export type MinisitePillar = {
  title: string;
  body: string;
};

/**
 * Hand-curated content for one chapter's mini-site. Every field is optional:
 * sections with no data are hidden rather than filled with placeholder copy.
 * People are names and roles only, never phones, emails, or addresses.
 */
export type ChapterMinisiteContent = {
  /** What the chapter does, shown as cards under "What we do". */
  pillars?: MinisitePillar[];
  /** Short notable moments ("Hosted 200 people at Vaisakhi 2026"). */
  highlights?: string[];
  /** Cover image URL, used when the leader has not set cover_photo_url. */
  coverImage?: string;
  /** Recurring gathering shown in "This week" when no meets_when is set. */
  recurring?: { when: string; where?: string };
};

const CONTENT: Record<string, ChapterMinisiteContent> = { gwu };

export const MINISITE_SLUGS = new Set(Object.keys(CONTENT));

export function isMinisite(slug: string): boolean {
  return MINISITE_SLUGS.has(slug);
}

export function minisiteContent(slug: string): ChapterMinisiteContent {
  return CONTENT[slug] ?? {};
}
