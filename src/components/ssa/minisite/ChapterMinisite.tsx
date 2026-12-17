// Branded multi-section chapter home for /ssas/[slug] (pilot chapters only;
// see src/lib/chapter-minisite.ts). Colors come from src/lib/school-colors.ts
// as CSS variables so every section can use the school's palette.
import type { CSSProperties } from 'react';
import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import type { USMEvent, Wrapped } from '@/lib/types';
import type { FaqItem } from '@/components/FaqAccordion';
import FaqAccordion from '@/components/FaqAccordion';
import { colorsFor } from '@/lib/school-colors';
import { minisiteContent } from '@/lib/chapter-minisite';
import MinisiteHero from './MinisiteHero';
import MinisiteThisWeek from './MinisiteThisWeek';
import MinisiteWhatWeDo from './MinisiteWhatWeDo';
import MinisitePhotoWall from './MinisitePhotoWall';
import MinisiteBoard from './MinisiteBoard';
import MinisiteJoin from './MinisiteJoin';

/** "#033C5A" -> "3 60 90", the form Tailwind's sc-* colors expect. */
function channels(hex: string): string {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
}

export default function ChapterMinisite({
  chapter: c,
  events,
  photos,
  wrapped,
  faq,
}: {
  chapter: Chapter;
  events: USMEvent[];
  photos: { id: string; url: string; caption?: string }[];
  wrapped: Wrapped | null;
  faq: { items: FaqItem[]; plain: { q: string; a: string }[] } | null;
}) {
  const colors = colorsFor(c.slug);
  const content = minisiteContent(c.slug);
  const style = {
    '--sc-primary': channels(colors.primary),
    '--sc-secondary': channels(colors.secondary),
    '--sc-on-primary': channels(colors.onPrimary),
    '--sc-on-secondary': channels(colors.onSecondary),
  } as CSSProperties;

  return (
    <div data-minisite style={style} className="bg-white">
      <MinisiteHero chapter={c} content={content} nextEvent={events[0] ?? null} />

      <div className="mx-auto grid max-w-wrap gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-20">
        <FadeUp>
          <MinisiteThisWeek chapter={c} events={events} content={content} />
        </FadeUp>
        <FadeUp delay={100}>
          <MinisiteWhatWeDo chapter={c} content={content} />
        </FadeUp>
      </div>

      <MinisitePhotoWall chapter={c} photos={photos} wrapped={wrapped} />
      <MinisiteBoard chapter={c} />
      <MinisiteJoin chapter={c} />

      {faq ? (
        <section className="mx-auto max-w-3xl px-5 py-14 sm:px-8 lg:py-20">
          <FadeUp>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Questions</p>
            <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">Good to know</h2>
            <div className="mt-6">
              <FaqAccordion items={faq.items} />
            </div>
          </FadeUp>
        </section>
      ) : null}
    </div>
  );
}
