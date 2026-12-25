// Pure row → app-shape mappers for the DB-driven content in migration 018.
// No Supabase import here, so these stay unit-testable and can be checked
// against the in-repo data they were seeded from.
import { eventsCatalog, type CatalogEvent, type TicketTier } from '@/lib/events-catalog';
import type { NewsCategory, NewsPost } from '@/lib/news-fallbacks';

export type EventCatalogRow = {
  slug: string | null;
  title: string;
  display_date: string | null;
  location: string | null;
  blurb: string | null;
  description?: string | null;
  price_cents: number | null;
  currency: string | null;
  tiers: TicketTier[] | null;
  register_path: string | null;
  sold_out: boolean | null;
  archived: boolean | null;
  not_open_yet: boolean | null;
  closed_note: string | null;
  flagship: boolean | null;
  starts_at: string | null;
  ends_at: string | null;
};

export type BlogPostRow = {
  slug: string;
  title: string;
  seo_title: string | null;
  author: string;
  category: string | null;
  published_at: string | null;
  excerpt: string | null;
  markdown: string | null;
  body: string[] | null;
  cover_image_url: string | null;
  cta: NewsPost['cta'] | null;
  faq: NewsPost['faq'] | null;
  sources: string[] | null;
  internal_links: string[] | null;
  keywords: string[] | null;
  cluster: string | null;
  is_humans_of_usm: boolean | null;
};

/** null → undefined, so a mapped object has the same keys as the in-repo one. */
const opt = <T,>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
const flag = (v: boolean | null | undefined): true | undefined => (v ? true : undefined);

/** '2027-01-22T08:00:00+00:00' → '2027-01-22T08:00:00Z' (the catalog's own format). */
export function isoUtc(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return undefined;
  return new Date(t).toISOString().replace('.000Z', 'Z');
}

/** Midnight UTC reads back as the 'YYYY-MM-DD' the posts were written with. */
export function postDate(v: string | null | undefined): string | undefined {
  const iso = isoUtc(v);
  if (!iso) return undefined;
  return iso.endsWith('T00:00:00Z') ? iso.slice(0, 10) : iso;
}

const codeCatalog = new Map(eventsCatalog.map((e) => [e.slug, e]));

/**
 * A DB catalog row as a CatalogEvent. For events that also exist in
 * src/lib/events-catalog.ts, price, currency, tiers and discount codes always
 * come from code: checkout charges from code, so the page must show the same
 * amount. DB prices only apply to DB-only events, and DB discount codes are
 * never used (approved rows are publicly readable).
 */
export function catalogEventFromRow(row: EventCatalogRow): CatalogEvent | null {
  if (!row.slug) return null;
  const code = codeCatalog.get(row.slug);
  const price = code
    ? { priceCents: code.priceCents, currency: code.currency, tiers: code.tiers, discounts: code.discounts }
    : { priceCents: row.price_cents ?? 0, currency: row.currency ?? 'usd', tiers: opt(row.tiers), discounts: undefined };

  const e: CatalogEvent = {
    slug: row.slug,
    title: row.title,
    date: row.display_date ?? '',
    location: row.location ?? '',
    blurb: row.blurb ?? row.description ?? '',
    priceCents: price.priceCents,
    currency: price.currency,
    soldOut: flag(row.sold_out),
    tiers: price.tiers,
    discounts: price.discounts,
    startsAt: isoUtc(row.starts_at),
    endsAt: isoUtc(row.ends_at),
    archived: flag(row.archived),
    registerPath: opt(row.register_path),
    notOpenYet: flag(row.not_open_yet),
    closedNote: opt(row.closed_note),
    flagship: flag(row.flagship),
  };
  // Drop undefined keys so the object matches the hand-written catalog entry.
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as CatalogEvent;
}

export function newsPostFromRow(row: BlogPostRow): NewsPost {
  const p: NewsPost = {
    slug: row.slug,
    title: row.title,
    author: row.author,
    category: opt(row.category) as NewsCategory | undefined,
    publishedAt: postDate(row.published_at),
    excerpt: opt(row.excerpt),
    body: opt(row.body),
    markdown: opt(row.markdown),
    coverImageUrl: opt(row.cover_image_url),
    seoTitle: opt(row.seo_title),
    cta: opt(row.cta),
    isHumansOfUSM: flag(row.is_humans_of_usm),
    faq: opt(row.faq),
    sources: opt(row.sources),
    internalLinks: opt(row.internal_links),
    keywords: opt(row.keywords),
    cluster: opt(row.cluster),
  };
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as NewsPost;
}
