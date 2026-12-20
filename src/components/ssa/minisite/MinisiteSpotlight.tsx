import FadeUp from '@/components/FadeUp';
import { spotlightActive, type ChapterMinisiteContent } from '@/lib/chapter-minisite';
import { ArrowRight } from '@/components/icons';

function range(start: string, end?: string) {
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', timeZone: 'UTC' };
  const a = new Date(`${start}T00:00:00Z`);
  if (!end) return a.toLocaleDateString('en-US', { ...opts, year: 'numeric' });
  const b = new Date(`${end}T00:00:00Z`);
  const sameMonth = a.getUTCMonth() === b.getUTCMonth();
  return `${a.toLocaleDateString('en-US', opts)}–${sameMonth ? b.getUTCDate() : b.toLocaleDateString('en-US', opts)}, ${b.getUTCFullYear()}`;
}

export default function MinisiteSpotlight({ spotlight: s }: { spotlight: ChapterMinisiteContent['spotlight'] }) {
  if (!s || !spotlightActive(s)) return null;
  return (
    <section className="mx-auto max-w-wrap px-5 pt-14 sm:px-8 lg:pt-20">
      <FadeUp>
        <div className="relative overflow-hidden rounded-panel bg-sc-secondary ring-1 ring-sc-primary/15 px-6 py-8 text-sc-on-secondary sm:px-10 sm:py-10 lg:flex lg:items-center lg:justify-between lg:gap-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">{s.eyebrow}</p>
            <h2 className="mt-2 font-display text-4xl font-bold tracking-tight sm:text-5xl">{s.title}</h2>
            <p className="mt-3 font-display text-lg font-semibold">
              {range(s.start, s.end)}
              {s.location ? <span className="font-body font-normal opacity-80"> · {s.location}</span> : null}
            </p>
            {s.blurb ? <p className="mt-3 max-w-xl leading-relaxed opacity-85">{s.blurb}</p> : null}
          </div>
          {s.cta ? (
            <div className="mt-6 shrink-0 lg:mt-0 lg:text-right">
              <a
                href={s.cta.href}
                className="inline-flex min-h-[52px] items-center rounded-btn bg-sc-primary px-7 py-3 font-display font-semibold text-sc-on-primary transition-transform hover:-translate-y-0.5"
              >
                {s.cta.label} <ArrowRight className="inline h-4 w-4" />
              </a>
              {s.note ? <p className="mt-2 text-sm font-semibold opacity-75">{s.note}</p> : null}
            </div>
          ) : null}
        </div>
      </FadeUp>
    </section>
  );
}
