// Server-side events catalog. Ticket prices live HERE (never trusted from the
// client) so the registration API can re-validate the amount before charging.
//
// Display lists (Events page, archive, calendar, homepage countdown) read the
// DB copy from migration 018 via getDisplayCatalog() in src/lib/cms.ts and fall
// back to this list. Checkout (register page, /api/register, the bespoke
// /west-coast-conference and /retreat pages) still reads THIS list through
// getCatalogEvent(), so prices, tiers and discount codes change here, in code.

// A dated pricing window (Early Bird / Regular / Late), or a flat rate with no
// date window at all (e.g. a "no hotel" option available the whole time).
// `opensAt`/`closesAt` omitted = unbounded on that side.
export type TicketTier = {
  id: string;
  label: string;
  priceCents: number;
  opensAt?: string;  // ISO 8601, inclusive
  closesAt?: string; // ISO 8601, exclusive
};

// A percent-off code, checked server-side against whatever tier the attendee
// actually resolves to (Early Bird/Regular/Late/No-Hotel) — never a flat
// dollar amount trusted from the client. Codes are matched case-insensitively.
export type DiscountCode = {
  code: string;
  label: string;
  percentOff: number; // 0-100
};

export type CatalogEvent = {
  slug: string;
  title: string;
  date: string;        // human-readable, for display ("Fall 2026")
  location: string;
  blurb: string;
  priceCents: number;  // 0 = free RSVP. Fallback/display price when `tiers` isn't set.
  currency: string;    // 'usd'
  soldOut?: boolean;
  // Multiple simultaneous price points (Early Bird/Regular/Late, or a flat
  // no-date-window option) instead of one flat priceCents. When set, the API
  // resolves the correct tier server-side via resolveTier() — never trust a
  // client-submitted tier id for price, only for *which* tier they're asking for.
  tiers?: TicketTier[];
  // Percent-off codes attendees can enter at registration (e.g. partner-school
  // or sevadaar codes). Resolved server-side via resolveDiscount() — applied
  // on top of whatever tier price was already resolved.
  discounts?: DiscountCode[];
  // Machine-readable dates for the calendar feed (/api/calendar.ics).
  // Only set these once the real date is known — an event without `startsAt`
  // is simply omitted from the feed. Do NOT try to derive these from `date`:
  // "Fall 2026" parses to Jan 1 and "August 21–23, 2026" doesn't parse at all,
  // so guessing produces either wrong entries or silently dropped ones.
  startsAt?: string;   // ISO 8601, e.g. '2026-08-21T17:00:00Z'
  endsAt?: string;     // ISO 8601
  // Past events, or ones whose next date isn't set yet. Kept in the catalog
  // (so /events/<slug>/register still resolves and old links don't 404) but
  // moved off the main Events page into /events/archive.
  archived?: boolean;
  // Some events have a bespoke landing page with a custom form — point the
  // CTA there instead of the generic /events/<slug>/register flow, so there's
  // only ever one registration path per event.
  registerPath?: string;
  // Announced, but registration hasn't opened (price and tiers not confirmed).
  // Kept off the registration list and the archive, and the register page and
  // API both refuse it, so no one can be charged an unconfirmed price.
  notOpenYet?: boolean;
  // A national flagship: eligible for the homepage countdown and hero badge.
  flagship?: boolean;
  // Registration or applications have closed but the event hasn't happened yet
  // (e.g. "Applications closed December 24."). Shown instead of a register CTA.
  closedNote?: string;
};

export const eventsCatalog: CatalogEvent[] = [
  {
    slug: '13hacks-2027',
    title: '13Hacks 2027',
    date: 'January 22–24, 2027',
    location: 'Krutch Theater, Clark Kerr Campus, UC Berkeley',
    blurb: 'The Sikh hackathon returns to UC Berkeley for a second year. Applications closed December 24. Follow along on Instagram during the weekend.',
    closedNote: 'Applications closed December 24.',
    // Price and tiers not confirmed yet. priceCents is a placeholder and is
    // never charged or shown while notOpenYet is set.
    priceCents: 0,
    currency: 'usd',
    notOpenYet: true,
    // Dates are verified; start and end times aren't announced, so these mark
    // midnight Pacific on Jan 22 and the end of Jan 24. The Supabase row is
    // still `pending`, which keeps it off the calendar, so the catalog lists it.
    startsAt: '2027-01-22T08:00:00Z',
    endsAt: '2027-01-25T08:00:00Z',
    flagship: true,
  },
  {
    slug: '13hacks-2026',
    title: '13Hacks 2026',
    date: 'January 2026',
    location: 'California',
    blurb: 'The first and largest Sikh-focused hackathon in America. Mentors from Nvidia, Tesla, Rippling, Kaiser, Accenture, and GE Healthcare.',
    priceCents: 1500,
    currency: 'usd',
    archived: true, // January 2026 — already happened.
  },
  {
    slug: 'leadership-retreat-2026',
    title: 'SSA Leadership Retreat',
    date: 'Fall 2026',
    location: 'West Coast',
    blurb: 'A retreat for SSA board members to recharge, learn from each other, and head back to campus with a plan and a sangat behind them.',
    priceCents: 0, // free RSVP — demonstrates the no-payment path
    currency: 'usd',
    archived: true, // "Fall 2026" — no firm date yet, so not open for registration.
  },
  {
    slug: 'west-coast-conference-2026',
    title: 'West Coast Conference',
    date: 'November 6–8, 2026',
    location: 'University of Southern California',
    blurb: 'USM\'s West Coast conference — speakers, workshops, and sangat from across the network, hosted at USC.',
    priceCents: 10000, // Early Bird, for display before a tier is resolved
    currency: 'usd',
    startsAt: '2026-11-06T18:00:00Z',
    endsAt: '2026-11-08T22:00:00Z',
    tiers: [
      // "Early Bird - now until the 26th" — closes at the start of Sept 26 Pacific.
      { id: 'early_bird', label: 'Early Bird', priceCents: 10000, closesAt: '2026-09-26T07:00:00Z' },
      // "Regular - Sept 26 - Oct 17" — through end of day Oct 17 Pacific.
      { id: 'regular', label: 'Regular', priceCents: 12500, opensAt: '2026-09-26T07:00:00Z', closesAt: '2026-10-18T07:00:00Z' },
      // "Late - Oct 18 - Oct 24th" — through end of day Oct 24 Pacific.
      { id: 'late', label: 'Late', priceCents: 15000, opensAt: '2026-10-18T07:00:00Z', closesAt: '2026-10-25T07:00:00Z' },
      // "No Hotel Ticket ($60)" — flat rate, no date window. Selected when the
      // attendee says they don't need housing, instead of picking a date tier.
      { id: 'no_hotel', label: 'No Hotel', priceCents: 6000 },
    ],
    discounts: [
      // USC Sikh Student Association — 25% off any tier.
      { code: 'USC26', label: 'USC', percentOff: 25 },
      // Sevadaars — 10% off any tier.
      { code: 'SEVA26', label: 'Sevadaar', percentOff: 10 },
    ],
    // Has a dedicated landing page with a richer form (school/major, housing +
    // roommate matching, waivers) — send people there, not the generic register route.
    registerPath: '/west-coast-conference',
  },
  {
    slug: 'west-coast-retreat-2026',
    title: 'West Coast SSA Leadership Retreat',
    date: 'October 23, 2026',
    location: 'Sierra Nevada Mountains, CA',
    blurb: 'A leadership getaway for SSA board members across the region — workshops, sangat, and recharging together in the Sierra Nevada Mountains. Space limited to 30.',
    priceCents: 7000,
    currency: 'usd',
    // Single-day event, Oct 23 (times are placeholders — adjust once the
    // schedule is set).
    startsAt: '2026-10-23T16:00:00Z',
    endsAt: '2026-10-24T01:00:00Z',
    // Has a dedicated landing page with a richer form (carpool, dietary,
    // emergency contact) — send people there, not the generic register route.
    registerPath: '/retreat',
  },
];

export function getCatalogEvent(slug: string): CatalogEvent | undefined {
  return eventsCatalog.find((e) => e.slug === slug);
}

/**
 * True once an event has ended (its end time, or start time if it has no end,
 * is in the past). Lets an event drop out of "Open for registration" on its
 * own instead of someone remembering to flip `archived`.
 */
export function isPastEvent(e: CatalogEvent, now = Date.now()): boolean {
  const end = e.endsAt ?? e.startsAt;
  return !!end && new Date(end).getTime() < now;
}

/** Events open for registration now, for the main Events page. */
export function getActiveEvents(now = Date.now(), events: CatalogEvent[] = eventsCatalog): CatalogEvent[] {
  return events.filter((e) => !e.archived && !e.notOpenYet && !isPastEvent(e, now));
}

/** Announced events whose registration hasn't opened yet. */
export function getAnnouncedEvents(now = Date.now(), events: CatalogEvent[] = eventsCatalog): CatalogEvent[] {
  return events.filter((e) => e.notOpenYet && !isPastEvent(e, now));
}

/** Past events and ones without a date yet, for /events/archive. */
export function getArchivedEvents(now = Date.now(), events: CatalogEvent[] = eventsCatalog): CatalogEvent[] {
  return events.filter((e) => !e.notOpenYet && (e.archived || isPastEvent(e, now)));
}

/** Where a given event's CTA should point. */
export function registerHref(e: CatalogEvent): string {
  if (e.notOpenYet) return '/events';
  return e.registerPath ?? `/events/${e.slug}/register`;
}

/** The next flagship that hasn't ended, for the homepage countdown. */
export function getNextFlagship(now = Date.now(), events: CatalogEvent[] = eventsCatalog): CatalogEvent | null {
  return (
    events
      .filter((e) => e.flagship && e.startsAt && !isPastEvent(e, now))
      .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!))[0] ?? null
  );
}

export function formatPrice(cents: number, currency = 'usd'): string {
  if (cents === 0) return 'Free';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

/**
 * Resolve which ticket tier applies right now — the ONLY place price is
 * decided for a tiered event. Never trust a client-submitted tier id for
 * price; this is what the API calls server-side to compute the real amount.
 *
 * `noHousing: true` selects the flat no-date-window tier (id `no_hotel`) if
 * one exists, bypassing the date-based tiers entirely. Otherwise picks the
 * date tier whose [opensAt, closesAt) window contains `now`.
 */
export function resolveTier(
  event: CatalogEvent,
  opts: { noHousing?: boolean } = {},
  now: Date = new Date()
): TicketTier | null {
  if (!event.tiers?.length) return null;
  const nowMs = now.getTime();

  if (opts.noHousing) {
    return event.tiers.find((t) => t.id === 'no_hotel') ?? null;
  }
  return (
    event.tiers.find((t) => {
      if (t.id === 'no_hotel') return false; // only selected explicitly above
      const afterOpen = !t.opensAt || nowMs >= new Date(t.opensAt).getTime();
      const beforeClose = !t.closesAt || nowMs < new Date(t.closesAt).getTime();
      return afterOpen && beforeClose;
    }) ?? null
  );
}

/**
 * Resolve a discount code against an event's code list — the ONLY place a
 * code is validated. Case/whitespace-insensitive on the input, but codes
 * themselves are stored uppercase. Returns null for a blank or unknown code
 * so callers can distinguish "no code entered" from "bad code" if needed.
 */
export function resolveDiscount(event: CatalogEvent, rawCode?: string | null): DiscountCode | null {
  const code = (rawCode ?? '').trim().toUpperCase();
  if (!code || !event.discounts?.length) return null;
  return event.discounts.find((d) => d.code.toUpperCase() === code) ?? null;
}

/** Apply a resolved discount to a price. Rounds to the nearest cent. */
export function applyDiscount(priceCents: number, discount: DiscountCode | null): number {
  if (!discount) return priceCents;
  return Math.round(priceCents * (1 - discount.percentOff / 100));
}
