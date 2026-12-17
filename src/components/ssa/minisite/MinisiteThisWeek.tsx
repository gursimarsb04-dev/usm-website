import type { Chapter } from '@/lib/chapters';
import type { USMEvent } from '@/lib/types';
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

function parts(iso: string) {
  const d = new Date(iso);
  const tz = 'America/Los_Angeles';
  return {
    day: d.toLocaleDateString('en-US', { day: 'numeric', timeZone: tz }),
    mon: d.toLocaleDateString('en-US', { month: 'short', timeZone: tz }),
    time: d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: tz }),
  };
}

function googleCalUrl(e: USMEvent) {
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    ...(e.location ? { location: e.location } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function MinisiteThisWeek({
  chapter: c,
  events,
  content,
}: {
  chapter: Chapter;
  events: USMEvent[];
  content: ChapterMinisiteContent;
}) {
  const when = c.details.meets_when || content.recurring?.when || null;
  const where = c.details.meets_where || content.recurring?.where || null;
  const upcoming = events.slice(0, 3);

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">On the calendar</p>
      <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">What&apos;s next</h2>

      {when ? (
        <div className="mt-6 rounded-2xl bg-sc-secondary/25 px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-sc-primary/70">We meet</p>
          <p className="mt-1 font-display text-lg font-semibold text-sc-primary">{when}</p>
          {where ? <p className="text-sm text-sc-primary/75">{where}</p> : null}
        </div>
      ) : null}

      {upcoming.length ? (
        <ul className="mt-6 divide-y divide-sc-primary/10 border-y border-sc-primary/10">
          {upcoming.map((e) => {
            const { day, mon, time } = parts(e.starts_at);
            const external = e.registration_url && !e.registration_url.startsWith('/');
            return (
              <li key={e.id} className="flex gap-4 py-4">
                <div className="w-14 shrink-0 rounded-xl bg-sc-primary py-2 text-center text-sc-on-primary">
                  <div className="font-display text-2xl font-bold leading-none">{day}</div>
                  <div className="mt-1 text-[10px] uppercase tracking-widest text-sc-secondary">{mon}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold leading-snug text-sc-primary">{e.title}</p>
                  <p className="mt-0.5 text-sm text-sc-primary/70">
                    {time}
                    {e.location ? ` · ${e.location}` : ''}
                  </p>
                  <div className="mt-2 flex gap-4 text-sm font-semibold">
                    {e.registration_url ? (
                      <a
                        href={e.registration_url}
                        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        data-track="event_register_click"
                        data-event-name={e.title}
                        className="text-sc-primary underline decoration-sc-secondary decoration-2 underline-offset-4"
                      >
                        RSVP
                      </a>
                    ) : null}
                    <a
                      href={googleCalUrl(e)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sc-primary/60 underline underline-offset-4 hover:text-sc-primary"
                    >
                      Add to calendar
                    </a>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-6 rounded-2xl border border-dashed border-sc-primary/20 px-5 py-6">
          <p className="text-sc-primary/80">Nothing on the calendar yet. Events are announced on Instagram first.</p>
          {c.instagram ? (
            <a
              href={c.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 font-semibold text-sc-primary underline decoration-sc-secondary decoration-2 underline-offset-4"
            >
              <InstagramGlyph className="h-4 w-4" /> Follow @{c.instagram.handle}
            </a>
          ) : null}
        </div>
      )}

      {content.pastEvents?.length ? (
        <div className="mt-10">
          <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Past events</h3>
          <ul className="mt-3 space-y-3">
            {content.pastEvents.map((e) => {
              const inner = (
                <>
                  <span className="block font-display font-semibold text-sc-primary">{e.title}</span>
                  <span className="block text-sm text-sc-primary/60">
                    {e.when}
                    {e.note ? ` · ${e.note}` : ''}
                  </span>
                </>
              );
              return (
                <li key={e.title}>
                  {e.href ? (
                    <a href={e.href} className="block rounded-xl px-3 py-2 -mx-3 transition-colors hover:bg-sc-primary/[0.05]">
                      {inner}
                    </a>
                  ) : (
                    <div className="px-0 py-2">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <a
        href={`/api/calendar.ics?ssa=${encodeURIComponent(c.slug)}`}
        className="mt-4 inline-block text-sm font-semibold text-sc-primary/60 underline underline-offset-4 hover:text-sc-primary"
      >
        Subscribe to our calendar
      </a>
    </section>
  );
}
