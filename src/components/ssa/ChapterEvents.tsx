import type { Chapter } from '@/lib/chapters';
import type { USMEvent } from '@/lib/types';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

function fmtDay(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'America/Los_Angeles' }),
    mon: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'America/Los_Angeles' }),
    time: d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Los_Angeles',
    }),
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
    ...(e.description ? { details: e.description } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function ChapterEvents({
  chapter: c,
  events,
}: {
  chapter: Chapter;
  events: USMEvent[];
}) {
  const upcoming = events.slice(0, 3);

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-teal">Next up</h2>

      {upcoming.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-teal/20 bg-white/60 px-5 py-6 text-center">
          <p className="text-teal-ink/80">No events posted yet.</p>
          {c.instagram ? (
            <a
              href={c.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-teal underline decoration-gold underline-offset-4"
            >
              <InstagramGlyph className="h-4 w-4" /> Follow @{c.instagram.handle} for the latest
            </a>
          ) : (
            <p className="mt-2 text-sm text-teal-soft">Check back soon.</p>
          )}
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {upcoming.map((e) => {
            const { day, mon, time } = fmtDay(e.starts_at);
            const external = e.registration_url && !e.registration_url.startsWith('/');
            return (
              <li key={e.id} className="rounded-2xl border border-teal/10 bg-white p-4 shadow-sm">
                <div className="flex gap-3">
                  <div className="w-12 shrink-0 rounded-xl bg-mist py-1.5 text-center">
                    <div className="font-display text-xl font-bold leading-none text-teal">{day}</div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-widest text-teal-soft">{mon}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-semibold text-teal-ink">{e.title}</div>
                    <div className="mt-0.5 text-sm text-teal-soft">
                      {time}
                      {e.location ? ` · ${e.location}` : ''}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                      {e.registration_url ? (
                        <a
                          href={e.registration_url}
                          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                          data-track="event_register_click"
                          data-event-name={e.title}
                          className="font-semibold text-teal underline decoration-gold underline-offset-4"
                        >
                          RSVP
                        </a>
                      ) : null}
                      <a
                        href={googleCalUrl(e)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-teal-soft underline underline-offset-4 hover:text-teal"
                      >
                        Add to calendar
                      </a>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <a
        href={`/api/calendar.ics?ssa=${encodeURIComponent(c.slug)}`}
        className="mt-3 inline-block text-sm font-semibold text-teal-soft underline underline-offset-4 hover:text-teal"
      >
        Subscribe to our calendar
      </a>
    </section>
  );
}
