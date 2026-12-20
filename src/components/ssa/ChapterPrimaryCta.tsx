import type { Chapter } from '@/lib/chapters';
import type { USMEvent } from '@/lib/types';
import InstagramGlyph from '@/components/ssa/InstagramGlyph';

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

export default function ChapterPrimaryCta({
  chapter: c,
  nextEvent,
}: {
  chapter: Chapter;
  nextEvent: USMEvent | null;
}) {
  if (nextEvent?.registration_url) {
    return (
      <a
        href={nextEvent.registration_url}
        target={nextEvent.registration_url.startsWith('/') ? undefined : '_blank'}
        rel={nextEvent.registration_url.startsWith('/') ? undefined : 'noopener noreferrer'}
        data-track="event_register_click"
        data-event-name={nextEvent.title}
        className="flex w-full flex-col items-center rounded-panel bg-teal px-5 py-4 text-center text-white transition-colors hover:bg-teal-ink"
      >
        <span className="font-display text-lg font-semibold">RSVP · {nextEvent.title}</span>
        <span className="mt-1 text-sm text-white/75">{fmtWhen(nextEvent.starts_at)}</span>
      </a>
    );
  }

  if (c.details.join_url) {
    return (
      <a
        href={c.details.join_url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center rounded-panel bg-teal px-5 py-4 font-display text-lg font-semibold text-white transition-colors hover:bg-teal-ink"
      >
        Join this chapter
      </a>
    );
  }

  if (c.instagram) {
    return (
      <a
        href={c.instagram.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center gap-2 rounded-panel bg-teal px-5 py-4 font-display text-lg font-semibold text-white transition-colors hover:bg-teal-ink"
      >
        <InstagramGlyph /> Follow @{c.instagram.handle}
      </a>
    );
  }

  return null;
}
