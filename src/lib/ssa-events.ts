import { sanitizeUrl } from '@/lib/ssa-page-content';

type Parsed = { values: Record<string, unknown> } | { error: string };

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function isoOrNull(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Validate an event create/update payload from the dashboard. */
export function parseEventBody(body: Record<string, unknown>): Parsed {
  const title = text(body.title, 200);
  if (!title) return { error: 'Event title is required' };
  const starts_at = isoOrNull(body.starts_at);
  if (!starts_at) return { error: 'A valid start date and time is required' };
  const ends_at = isoOrNull(body.ends_at);
  if (ends_at && ends_at < starts_at) return { error: 'End time must be after the start' };
  const rawUrl = text(body.registration_url, 500);
  const registration_url = rawUrl ? sanitizeUrl(rawUrl) : null;
  if (rawUrl && !registration_url) return { error: 'Registration link must be a valid URL' };
  return {
    values: {
      title,
      description: text(body.description, 4000),
      starts_at,
      ends_at,
      location: text(body.location, 300),
      registration_url,
      type: text(body.type, 60),
    },
  };
}
