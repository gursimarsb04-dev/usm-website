import type { Chapter } from '@/lib/chapters';
import { chapterHeading } from '@/lib/chapters';
import type { USMEvent } from '@/lib/types';
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';
import { joinLink } from '@/lib/chapter-links';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

// Diamond lattice, drawn in currentColor via mask so it takes the school accent.
const LATTICE =
  "url(\"data:image/svg+xml,%3Csvg width='36' height='36' viewBox='0 0 36 36' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M18 2 L34 18 L18 34 L2 18 Z' fill='none' stroke='black' stroke-width='1'/%3E%3C/svg%3E\")";

function fmtWhen(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Los_Angeles',
  });
}

export default function MinisiteHero({
  chapter: c,
  content,
  nextEvent,
}: {
  chapter: Chapter;
  content: ChapterMinisiteContent;
  nextEvent: USMEvent | null;
}) {
  const d = c.details;
  const cover = d.cover_photo_url || content.coverImage || null;
  const place = [c.city, c.state].filter(Boolean).join(', ');
  const lede = d.tagline || content.legacy || c.bio?.split('\n')[0] || null;
  const join = joinLink(c);

  const primaryCls =
    'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-sc-secondary px-7 py-3 font-display text-base font-semibold text-sc-on-secondary shadow-lg shadow-black/20 transition-transform hover:-translate-y-0.5';
  const ghostCls =
    'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-sc-on-primary/30 px-6 py-3 font-semibold text-sc-on-primary transition-colors hover:bg-sc-on-primary/10';

  return (
    <section className="relative isolate overflow-hidden bg-sc-primary text-sc-on-primary">
      {cover ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-sc-primary from-35% via-sc-primary/60 to-sc-primary/0 lg:bg-gradient-to-r lg:from-sc-primary lg:via-sc-primary/85 lg:to-sc-primary/20" />
        </>
      ) : (
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-sc-secondary opacity-[0.14]"
          style={{ maskImage: LATTICE, WebkitMaskImage: LATTICE, maskSize: '36px', WebkitMaskSize: '36px' }}
        />
      )}
      <div
        aria-hidden
        className="absolute -right-32 -top-32 -z-10 h-96 w-96 rounded-full bg-sc-secondary opacity-20 blur-3xl"
      />

      <div id="minisite-hero" className={`mx-auto max-w-wrap px-5 pb-16 sm:px-8 lg:pb-24 ${cover ? 'pt-48 sm:pt-64 lg:pt-40' : 'pt-12 lg:pt-20'}`}>
        <div className="flex items-center gap-4">
          {d.logo_url || c.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={d.logo_url || c.image!}
              alt={`${c.displayName} logo`}
              className="h-16 w-16 rounded-panel object-cover ring-2 ring-sc-secondary sm:h-20 sm:w-20"
            />
          ) : (
            <div
              aria-hidden
              className="grid h-16 w-16 place-items-center rounded-panel bg-sc-secondary sm:h-20 sm:w-20"
            >
              <span className={`font-display font-bold tracking-tight text-sc-on-secondary ${c.initials.length > 3 ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'}`}>
                {c.initials}
              </span>
            </div>
          )}
          <p className="text-xs font-semibold uppercase leading-relaxed tracking-[0.2em] text-sc-secondary">
            Sikh Student Association
            <span className="block text-sc-on-primary/70">
              {c.school}
              {place ? ` · ${place}` : ''}
            </span>
          </p>
        </div>

        <h1 className="mt-8 max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
          {chapterHeading(c)}
        </h1>
        {lede ? (
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-sc-on-primary/80 sm:text-xl">{lede}</p>
        ) : null}

        <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {nextEvent?.registration_url ? (
            <a
              href={nextEvent.registration_url}
              {...(nextEvent.registration_url.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
              data-track="event_register_click"
              data-event-name={nextEvent.title}
              className={primaryCls}
            >
              RSVP · {nextEvent.title}
              <span className="font-body text-sm font-normal opacity-70">{fmtWhen(nextEvent.starts_at)}</span>
            </a>
          ) : join ? (
            <a href={join.href} target="_blank" rel="noopener noreferrer" className={primaryCls}>
              Join the group chat
            </a>
          ) : null}
          {c.instagram ? (
            <a
              href={c.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className={nextEvent?.registration_url || join ? ghostCls : primaryCls}
            >
              <InstagramGlyph className="h-5 w-5" /> @{c.instagram.handle}
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}
