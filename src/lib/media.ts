// Photos from data/media-manifest.json. Only photos a person has checked
// (vetted: true, with real alt text and a known secret) are ever returned, so
// an unchecked Flickr candidate can't reach the page.
import manifest from '../../data/media-manifest.json';

type Candidate = {
  id: string;
  secret: string | null;
  title?: string;
  taken?: string | null;
  alt_text?: string | null;
  alt_text_draft?: string;
  vetted: boolean;
};

type ManifestEvent = {
  event_tag: string;
  program_tag?: string;
  event: string;
  candidates: Candidate[];
};

export type VettedPhoto = {
  id: string;
  eventTag: string;
  event: string;
  alt: string;
  /** Flickr static URL. size: w=400px, b=1024px, h=1600px. */
  src: (size?: 'w' | 'b' | 'h') => string;
};

const events = (manifest as { events: ManifestEvent[] }).events;

function toPhoto(e: ManifestEvent, c: Candidate): VettedPhoto | null {
  if (!c.vetted || !c.secret || !c.alt_text) return null;
  const secret = c.secret;
  return {
    id: c.id,
    eventTag: e.event_tag,
    event: e.event,
    alt: c.alt_text,
    src: (size = 'b') => `https://live.staticflickr.com/65535/${c.id}_${secret}_${size}.jpg`,
  };
}

/** Vetted photos for one event tag (e.g. "13hacks-2026") or program tag. */
export function getVettedPhotos(tag: string): VettedPhoto[] {
  return events
    .filter((e) => e.event_tag === tag || e.program_tag === tag)
    .flatMap((e) => e.candidates.map((c) => toPhoto(e, c)))
    .filter((p): p is VettedPhoto => p !== null);
}
