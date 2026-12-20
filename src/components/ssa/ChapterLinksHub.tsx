import type { Chapter } from '@/lib/chapters';
import { chapterLinks } from '@/lib/chapter-links';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

export default function ChapterLinksHub({ chapter: c }: { chapter: Chapter }) {
  const items = chapterLinks(c);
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
                  ? 'flex min-h-[52px] items-center justify-center gap-2 rounded-panel bg-gold px-4 py-3 text-center font-display font-semibold text-teal-ink transition-colors hover:bg-gold-deep'
                  : 'flex min-h-[52px] items-center justify-center gap-2 rounded-panel border border-teal/15 bg-white px-4 py-3 text-center font-semibold text-teal transition-colors hover:border-teal/40 hover:bg-mist/60'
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
