// Recap layout for a past USM event (DESIGN.md §5, step 4): what it was, any
// verified Story Bank result, and an email CTA for the next one. Registration
// forms are gone once an event has passed.
import Link from 'next/link';
import NewsletterSignup from '@/components/NewsletterSignup';
import { ArrowRight } from '@/components/icons';

export type RecapStat = { value: string; label: string; source: string };

export default function EventRecap({
  title,
  when,
  where,
  host,
  children,
  stat,
  source,
  footer,
}: {
  title: string;
  when: string;
  where: string;
  host?: string;
  children: React.ReactNode;
  stat?: RecapStat;
  source: string;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <Link href="/events" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-hover">
        <ArrowRight className="h-4 w-4 rotate-180" />
        All events
      </Link>
      <div className="mt-6 grid gap-12 md:grid-cols-[1.4fr_1fr] md:gap-16">
        <div>
          {host && <p className="font-display text-sm font-semibold text-brand">{host}</p>}
          <h1 className="mt-1 font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">{title}</h1>
          <dl className="mt-6 grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-ink pt-4 text-[15px]">
            <dt className="text-muted">When</dt>
            <dd className="m-0 text-ink">{when}</dd>
            <dt className="text-muted">Where</dt>
            <dd className="m-0 text-ink">{where}</dd>
            <dt className="text-muted">Status</dt>
            <dd className="m-0 text-ink">This event has passed. Thank you to everyone who came.</dd>
          </dl>
          <div className="mt-8 max-w-[36em] space-y-4 leading-relaxed text-ink">{children}</div>
          {stat && (
            <div className="mt-8 flex max-w-md items-baseline gap-5 border-y border-rule py-5">
              <b className="flex-none font-serif text-[44px] font-semibold italic leading-none text-brand">{stat.value}</b>
              <span className="text-[15px] leading-snug text-ink">
                {stat.label}
                <small className="mt-1 block text-[13px] text-muted">{stat.source}</small>
              </span>
            </div>
          )}
        </div>

        <aside className="self-start rounded-panel bg-navy p-6 text-white md:p-8">
          <h2 className="font-display text-2xl font-bold leading-tight">
            Hear about the next one <span className="font-serif font-semibold italic text-accent">first.</span>
          </h2>
          <p className="mb-5 mt-2 text-muted-on-navy">One email a month: events, scholarships and SSA wins.</p>
          <NewsletterSignup source={source} />
          <Link href="/events" className="mt-6 inline-flex items-center gap-1.5 font-display text-sm font-semibold text-white hover:text-accent">
            See upcoming events
            <ArrowRight />
          </Link>
        </aside>
      </div>
      {footer && <div className="mt-16 max-w-3xl">{footer}</div>}
    </div>
  );
}
