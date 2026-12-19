// The chapter's public links in display order, deduplicated. Shared by the
// link-in-bio hub and the mini-site Join section.
import type { Chapter } from '@/lib/chapters';
import type { SocialKey } from '@/lib/ssa-page-content';

export type ChapterLink = { key: string; label: string; href: string; primary?: boolean };

const LABELS: Partial<Record<SocialKey | 'join' | 'campus', string>> = {
  join: 'Join chat / signup',
  instagram: 'Instagram',
  website: 'Website',
  linktree: 'Linktree',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  youtube: 'YouTube',
  discord: 'Discord',
  x: 'X / Twitter',
  campus: 'Campus listing',
};

const SOCIAL_ORDER: SocialKey[] = ['website', 'linktree', 'tiktok', 'linkedin', 'facebook', 'youtube', 'discord', 'x'];

/** Group-chat invite links found in research (GroupMe, Discord, WhatsApp). */
const CHAT_LINK = /groupme\.com\/join_group|discord\.(gg|com\/invite)|chat\.whatsapp\.com/i;

export function chapterLinks(c: Chapter): ChapterLink[] {
  const items: ChapterLink[] = [];
  const socials = c.details.socials;

  if (c.details.join_url) {
    items.push({ key: 'join', label: LABELS.join!, href: c.details.join_url, primary: true });
  }

  if (c.instagram) {
    // Prefer verified Instagram; skip duplicate socials.instagram URL.
    items.push({ key: 'instagram', label: `@${c.instagram.handle}`, href: c.instagram.url });
  } else if (socials.instagram) {
    items.push({ key: 'instagram', label: LABELS.instagram!, href: socials.instagram });
  }

  for (const key of SOCIAL_ORDER) {
    const href = socials[key];
    if (!href) continue;
    items.push({ key, label: LABELS[key]!, href });
  }

  for (const link of c.research.links) {
    if (items.some((i) => i.href === link.url)) continue;
    // Skip anything that looks like mailto (privacy).
    if (/^mailto:/i.test(link.url) || (/@/.test(link.label) && /email/i.test(link.label))) continue;
    items.push({ key: `research-${link.url}`, label: link.label || LABELS.campus!, href: link.url });
  }

  return items;
}

/** The best "join" link: the leader's join URL, else a sourced group-chat invite. */
export function joinLink(c: Chapter): ChapterLink | null {
  const links = chapterLinks(c);
  return links.find((l) => l.key === 'join') ?? links.find((l) => CHAT_LINK.test(l.href)) ?? null;
}
