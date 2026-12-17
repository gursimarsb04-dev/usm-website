import type { Chapter } from '@/lib/chapters';
import type { SocialKey } from '@/lib/ssa-page-content';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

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

type LinkItem = { key: string; label: string; href: string; primary?: boolean };

export default function ChapterLinksHub({ chapter: c }: { chapter: Chapter }) {
  const items: LinkItem[] = [];
  const socials = c.details.socials;

  if (c.details.join_url) {
    items.push({ key: 'join', label: LABELS.join!, href: c.details.join_url, primary: true });
  }

  if (c.instagram) {
    // Prefer verified Instagram; skip duplicate socials.instagram URL.
    items.push({
      key: 'instagram',
      label: `@${c.instagram.handle}`,
      href: c.instagram.url,
    });
  } else if (socials.instagram) {
    items.push({ key: 'instagram', label: LABELS.instagram!, href: socials.instagram });
  }

  const order: SocialKey[] = ['website', 'linktree', 'tiktok', 'linkedin', 'facebook', 'youtube', 'discord', 'x'];
  for (const key of order) {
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

  if (!items.length) return null;

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-teal">Links</h2>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => (
          <li key={item.key}>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={
                item.primary
                  ? 'flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-gold px-4 py-3 text-center font-display font-semibold text-teal-ink transition-colors hover:bg-gold-deep'
                  : 'flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-teal/15 bg-white px-4 py-3 text-center font-semibold text-teal transition-colors hover:border-teal/40 hover:bg-mist/60'
              }
            >
              {item.key === 'instagram' ? <InstagramGlyph className="h-4 w-4 shrink-0" /> : null}
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
