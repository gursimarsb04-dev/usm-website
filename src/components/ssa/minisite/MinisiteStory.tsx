import FadeUp from '@/components/FadeUp';
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

export default function MinisiteStory({ content, heading }: { content: ChapterMinisiteContent; heading: string }) {
  const { story, timeline } = content;
  if (!story && !timeline?.length) return null;

  return (
    <section className="bg-sc-primary/[0.04]">
      <div className="mx-auto grid max-w-wrap gap-12 px-5 py-14 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <FadeUp>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Our story</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">{heading}</h2>
          {story ? (
            <figure className="mt-6">
              <blockquote className="border-l-4 border-sc-secondary pl-5 font-display text-2xl leading-snug text-sc-primary">
                “{story.text}”
              </blockquote>
              {story.source ? (
                <figcaption className="mt-3 pl-5 text-sm text-sc-primary/60">
                  From{' '}
                  <a href={story.source.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-sc-primary">
                    {story.source.label}
                  </a>
                </figcaption>
              ) : null}
            </figure>
          ) : null}
        </FadeUp>

        {timeline?.length ? (
          <FadeUp delay={100}>
            <ol className="relative border-l-2 border-sc-primary/15 pl-6">
              {timeline.map((t) => (
                <li key={t.year + t.text} className="relative pb-7 last:pb-0">
                  <span aria-hidden className="absolute -left-[33px] top-1.5 h-4 w-4 rotate-45 border-2 border-white bg-sc-secondary" />
                  <p className="font-display text-sm font-bold uppercase tracking-widest text-sc-primary/60">{t.year}</p>
                  <p className="mt-1 text-lg leading-snug text-sc-primary">{t.text}</p>
                </li>
              ))}
            </ol>
          </FadeUp>
        ) : null}
      </div>
    </section>
  );
}
