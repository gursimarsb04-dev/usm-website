import type { Chapter } from '@/lib/chapters';
import { chapterHeading } from '@/lib/chapters';

export default function ChapterHero({ chapter: c }: { chapter: Chapter }) {
  const heading = chapterHeading(c);
  const d = c.details;
  const place = [c.city, c.state].filter(Boolean).join(', ');

  return (
    <section className="relative overflow-hidden">
      {d.cover_photo_url ? (
        <div className="relative h-36 w-full sm:h-44">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={d.cover_photo_url} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-sand via-sand/40 to-transparent" />
        </div>
      ) : (
        <div
          className="h-24 w-full bg-gradient-to-br from-teal via-teal-soft to-teal-ink sm:h-28"
          aria-hidden
        />
      )}

      <div className={`relative mx-auto max-w-lg px-5 ${d.cover_photo_url ? '-mt-12' : '-mt-10'} pb-2`}>
        <div className="flex flex-col items-center text-center">
          {c.image || d.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={d.logo_url || c.image!}
              alt={`${c.displayName} logo`}
              className="h-24 w-24 rounded-panel object-cover shadow-lg ring-4 ring-sand"
            />
          ) : (
            <div
              aria-hidden
              className="grid h-24 w-24 place-items-center rounded-panel bg-gradient-to-br from-gold to-gold-deep shadow-lg ring-4 ring-sand"
            >
              <span className="font-display text-3xl font-bold tracking-tight text-teal-ink">{c.initials}</span>
            </div>
          )}

          <h1 className="mt-4 font-display text-3xl font-bold leading-tight text-teal-ink sm:text-4xl">{heading}</h1>
          <p className="mt-2 text-base text-teal-soft">
            {c.school}
            {place ? <span className="text-teal-soft/70"> · {place}</span> : null}
          </p>
          {d.tagline ? (
            <p className="mt-3 max-w-sm font-display text-lg leading-snug text-teal">{d.tagline}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
