// Branded multi-section chapter home for /ssas/[slug] (pilot chapters only;
// see src/lib/chapter-minisite.ts). Structure follows how peer campus
// networks build chapter pages: photo hero, social proof, flagship event,
// upcoming + past events, story, photos, clear join steps, network links.
// Colors come from src/lib/school-colors.ts as RGB CSS variables.
import type { CSSProperties } from 'react';
import FadeUp from '@/components/FadeUp';
import FaqAccordion, { type FaqItem } from '@/components/FaqAccordion';
import type { Chapter } from '@/lib/chapters';
import type { USMEvent, Wrapped } from '@/lib/types';
import { colorsFor } from '@/lib/school-colors';
import { minisiteContent } from '@/lib/chapter-minisite';
import { joinLink } from '@/lib/chapter-links';
import MinisiteHero from './MinisiteHero';
import MinisiteStats from './MinisiteStats';
import MinisiteSpotlight from './MinisiteSpotlight';
import MinisiteThisWeek from './MinisiteThisWeek';
import MinisiteWhatWeDo from './MinisiteWhatWeDo';
import MinisiteStory from './MinisiteStory';
import MinisitePhotoWall from './MinisitePhotoWall';
import MinisiteBoard from './MinisiteBoard';
import MinisiteJoin from './MinisiteJoin';
import MinisiteNetwork from './MinisiteNetwork';
import MinisiteStickyJoin from './MinisiteStickyJoin';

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
  nearby,
}: {
  chapter: Chapter;
  events: USMEvent[];
  photos: { id: string; url: string; caption?: string }[];
  wrapped: Wrapped | null;
  faq: { items: FaqItem[]; plain: { q: string; a: string }[] } | null;
  nearby: Chapter[];
}) {
  const colors = colorsFor(c.slug);
  const content = minisiteContent(c.slug);
  const style = {
    '--sc-primary': channels(colors.primary),
    '--sc-secondary': channels(colors.secondary),
    '--sc-on-primary': channels(colors.onPrimary),
    '--sc-on-secondary': channels(colors.onSecondary),
  } as CSSProperties;
  const join = joinLink(c);

  return (
    <div data-minisite style={style} className="bg-white">
      <MinisiteHero chapter={c} content={content} nextEvent={events[0] ?? null} />
      <MinisiteStats stats={content.stats} />
      <MinisiteSpotlight spotlight={content.spotlight} />

      <div className="mx-auto grid max-w-wrap gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-20">
        <FadeUp>
          <MinisiteThisWeek chapter={c} events={events} content={content} />
        </FadeUp>
        <FadeUp delay={100}>
          <MinisiteWhatWeDo chapter={c} content={content} />
        </FadeUp>
      </div>

      <MinisiteStory content={content} heading={`Rooted at ${c.school}`} />
      <MinisitePhotoWall chapter={c} photos={photos} content={content} wrapped={wrapped} />
      <MinisiteBoard chapter={c} />
      <MinisiteJoin chapter={c} />
      <MinisiteNetwork chapter={c} nearby={nearby} />

      {faq ? (
        <section className="border-t border-sc-primary/10">
          <div className="mx-auto max-w-3xl px-5 py-14 sm:px-8 lg:py-20">
            <FadeUp>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Questions</p>
              <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">Good to know</h2>
              <div className="mt-6">
                <FaqAccordion items={faq.items} />
              </div>
            </FadeUp>
          </div>
        </section>
      ) : null}

      <MinisiteStickyJoin label={join ? 'Join the group chat' : 'How to join'} href={join?.href ?? '#join'} />
    </div>
  );
}
