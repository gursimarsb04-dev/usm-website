// Unified calendar: USM national + every SSA's events, one filterable feed.
import Link from 'next/link';
import FadeUp from '@/components/FadeUp';
import Card from '@/components/Card';
import { PageHeader, SectionHeading } from '@/components/Section';
import { getActiveEvents, getAnnouncedEvents, getArchivedEvents, formatPrice, getCatalogEvent, registerHref } from '@/lib/events-catalog';
import { buttonClass } from '@/components/Button';
import { ArrowRight } from '@/components/icons';
import { getUpcomingCalendarEvents, chapterOptions, typeOptions } from '@/lib/calendar';
import { getCatalog } from '@/lib/events-db';
import CalendarSubscribeButton from '@/components/CalendarSubscribeButton';
import EventsExplorer from './EventsExplorer';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import { calendarEventSchema } from '@/lib/schema';

// Catalog events come from Supabase (src/lib/events-db.ts); re-check every minute.
export const revalidate = 60;
export const metadata = pageMetadata({
  path: '/events',
  title: 'Events',
  description:
    'Upcoming USM national events and Sikh Student Association events from chapters across the network. Register for conferences and subscribe to the calendar.',
});

export default async function Events() {
  const [events, catalog] = await Promise.all([getUpcomingCalendarEvents(), getCatalog()]);
  const activeEvents = getActiveEvents(Date.now(), catalog);
  const announced = getAnnouncedEvents(Date.now(), catalog);
  const archivedEvents = getArchivedEvents(Date.now(), catalog);
  const chapters = chapterOptions(events);
  const types = typeOptions(events);
  // One Event object per upcoming entry; catalog events use their richer data.
  const eventLd = events
    .map((e) => calendarEventSchema(e, e.id.startsWith('catalog:') ? getCatalogEvent(e.id.slice(8), catalog) : undefined))
    .filter(Boolean) as object[];

  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      {eventLd.length > 0 && <JsonLd data={eventLd} />}
      <FadeUp>
        <PageHeader
          title="Events"
          intro="Everything happening across the movement — national events and every chapter's, in one place."
        >
          {/* webcal:// so one tap subscribes in the OS calendar app; the .ics
              fallback link covers desktop browsers that don't register webcal. */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <CalendarSubscribeButton />
            <Link
              href="/events/submit"
              className={buttonClass('outline')}
            >
              Submit an event
            </Link>
          </div>
        </PageHeader>
      </FadeUp>

      {/* Register-now events (server catalog with ticketing) stay highlighted up
          top — these are the paid USM national events with a firm date. */}
      {/* Announced flagships whose registration isn't open yet. */}
      {announced.map((e) => (
        <section key={e.slug} className="mt-10 flex flex-col gap-5 rounded-panel bg-accent p-6 text-navy md:flex-row md:items-center md:justify-between md:p-8">
          <div>
            <p className="font-display text-sm font-semibold">Coming up · USM flagship</p>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.02em]">{e.title}</h2>
            <p className="mt-1">{e.date} · {e.location}</p>
            <p className="mt-1 text-sm">Registration opens soon.</p>
          </div>
          <a href="#newsletter" data-track="flagship_notify_click" data-event-name={e.title} className={buttonClass('navy')}>
            Get notified
            <ArrowRight />
          </a>
        </section>
      ))}

      {activeEvents.length > 0 && (
        <FadeUp className="mt-10">
          <SectionHeading className="mb-5">Open for registration</SectionHeading>
          <div className="grid gap-5 md:grid-cols-2">
            {activeEvents.map((e) => (
              <Card key={e.slug} className="flex flex-col">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-sm font-semibold text-brand">USM national</span>
                  <span className="tabular rounded-btn bg-brand-tint px-2.5 py-1 text-sm font-semibold text-navy">
                    {formatPrice(e.priceCents, e.currency)}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-xl font-semibold text-ink">{e.title}</h3>
                <p className="mt-0.5 text-sm text-muted">{e.date}</p>
                <p className="mt-2 flex-1 text-ink">{e.blurb}</p>
                <Link
                  href={registerHref(e)}
                  data-track="event_register_click"
                  data-event-name={e.title}
                  className={buttonClass('navy', 'mt-4 justify-center')}
                >
                  {e.priceCents > 0 ? 'Register' : 'RSVP (free)'}
                </Link>
              </Card>
            ))}
          </div>
        </FadeUp>
      )}

      {/* The unified, filterable calendar — every chapter + national. */}
      <FadeUp className="mt-14">
        <SectionHeading className="mb-5">Across the network</SectionHeading>
        <EventsExplorer events={events} chapters={chapters} types={types} />
      </FadeUp>

      {archivedEvents.length > 0 && (
        <FadeUp className="mt-16 text-center">
          <Link
            href="/events/archive"
            className="inline-flex items-center gap-1.5 font-display font-semibold text-brand hover:text-brand-hover"
          >
            Browse past USM events
            <ArrowRight />
          </Link>
        </FadeUp>
      )}
    </div>
  );
}
