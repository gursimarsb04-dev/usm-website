import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import { chapterLinks, joinLink } from '@/lib/chapter-links';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

const DEFAULT_WELCOME =
  'New to campus or new to Sikhi? You’re welcome here. Come to a meeting, say hi on Instagram, or jump into the next event. No experience needed.';

export default function MinisiteJoin({ chapter: c }: { chapter: Chapter }) {
  const join = joinLink(c);
  const links = chapterLinks(c).filter((l) => l.href !== join?.href);
  const welcome = c.details.welcome_text || DEFAULT_WELCOME;

  return (
    <section className="bg-sc-primary text-sc-on-primary">
      <div className="mx-auto grid max-w-wrap gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-24">
        <FadeUp>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-secondary">Get involved</p>
          <h2 className="mt-2 font-display text-4xl font-bold leading-tight sm:text-5xl">Come through.</h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-sc-on-primary/80">{welcome}</p>
          {join ? (
            <a
              href={join.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex min-h-[52px] items-center rounded-full bg-sc-secondary px-7 py-3 font-display font-semibold text-sc-on-secondary transition-transform hover:-translate-y-0.5"
            >
              Join the group chat
            </a>
          ) : null}
        </FadeUp>

        {links.length ? (
          <FadeUp delay={100}>
            <ul className="divide-y divide-sc-on-primary/15 border-y border-sc-on-primary/15">
              {links.map((l) => (
                <li key={l.key}>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between gap-4 py-4 font-semibold transition-colors hover:text-sc-secondary"
                  >
                    <span className="flex items-center gap-3">
                      {l.key === 'instagram' ? <InstagramGlyph className="h-5 w-5" /> : null}
                      {l.label}
                    </span>
                    <span aria-hidden className="text-sc-secondary transition-transform group-hover:translate-x-1">
                      ↗
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </FadeUp>
        ) : null}
      </div>
    </section>
  );
}
