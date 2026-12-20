import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import { chapterLinks, joinLink } from '@/lib/chapter-links';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';
import { ExternalArrow } from '@/components/icons';

const DEFAULT_WELCOME =
  'New to campus or new to Sikhi? You’re welcome here. No experience needed, and you don’t have to know anyone.';

type Step = { title: string; body: string; href?: string; cta?: string };

export default function MinisiteJoin({ chapter: c }: { chapter: Chapter }) {
  const join = joinLink(c);
  const website = c.details.socials.website || c.research.links.find((l) => /chapter's website/i.test(l.label))?.url || null;
  const links = chapterLinks(c).filter((l) => l.href !== join?.href);
  const welcome = c.details.welcome_text || DEFAULT_WELCOME;

  const steps: Step[] = [];
  if (c.instagram) {
    steps.push({ title: `Follow @${c.instagram.handle}`, body: 'Events, meeting spots and announcements go up here first.', href: c.instagram.url, cta: 'Open Instagram' });
  }
  if (join) {
    steps.push({ title: 'Join the group chat', body: 'Say hi and get added to the chapter’s chat.', href: join.href, cta: 'Join' });
  } else if (website) {
    steps.push({ title: 'Visit the chapter site', body: 'Sign-ups, the member form and more about the chapter.', href: website, cta: 'Open site' });
  }
  steps.push({
    title: 'Come to the next event',
    body: c.details.meets_when ? `We meet ${c.details.meets_when}${c.details.meets_where ? ` at ${c.details.meets_where}` : ''}.` : 'Bring a friend. Everyone is welcome, Sikh or not.',
  });

  return (
    <section id="join" className="scroll-mt-16 bg-sc-primary text-sc-on-primary">
      <div className="mx-auto max-w-wrap px-5 py-16 sm:px-8 lg:py-24">
        <FadeUp>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-secondary">Get involved</p>
          <h2 className="mt-2 font-display text-4xl font-bold leading-tight sm:text-5xl">{steps.length > 1 ? `Join in ${steps.length} steps` : 'Come say hi'}</h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-sc-on-primary/80">{welcome}</p>
        </FadeUp>

        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title}>
              <FadeUp delay={i * 80} className="flex h-full flex-col rounded-panel bg-sc-on-primary/[0.07] p-6 ring-1 ring-sc-on-primary/10">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-sc-secondary font-display text-lg font-bold text-sc-on-secondary ring-1 ring-sc-primary/25">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-display text-xl font-semibold">{s.title}</h3>
                <p className="mt-1 flex-1 text-sc-on-primary/75">{s.body}</p>
                {s.href ? (
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-2 self-start font-semibold text-sc-secondary underline decoration-2 underline-offset-4"
                  >
                    {s.cta} <ExternalArrow className="inline h-4 w-4" />
                  </a>
                ) : null}
              </FadeUp>
            </li>
          ))}
        </ol>

        {links.length ? (
          <ul className="mt-10 flex flex-wrap gap-2">
            {links.map((l) => (
              <li key={l.key}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-btn border border-sc-on-primary/25 px-4 py-2 text-sm font-semibold transition-colors hover:bg-sc-on-primary/10"
                >
                  {l.key === 'instagram' ? <InstagramGlyph className="h-4 w-4" /> : null}
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
