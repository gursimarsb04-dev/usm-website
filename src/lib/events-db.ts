// National catalog events from Supabase, with the hardcoded catalog as fallback.
//
// getCatalog() is what pages and /api/register use. It returns the rows of
// `events` with show_in_catalog = true (migration 018) when Supabase has any,
// and src/lib/events-catalog.ts otherwise: before the migration is applied, if
// env vars are missing, if RLS hides the rows, or if anything fails. It never
// throws.
//
// Ticketing reads the same list, so the price a page shows is always the price
// /api/register charges. Price rules (resolveTier, resolveDiscount,
// applyDiscount) and the notOpenYet refusal are unchanged; they live in
// events-catalog.ts and run on whichever list this returns.
import { cache } from 'react';
import { supabasePublic } from '@/lib/supabase-public';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import {
  eventsCatalog,
  type CatalogEvent,
  type DiscountCode,
  type TicketTier,
} from '@/lib/events-catalog';

type CatalogRow = {
  slug: string | null;
  title: string;
  display_date: string | null;
  location: string | null;
  blurb: string | null;
  price_cents: number | null;
  currency: string | null;
  tiers: unknown;
  discounts: unknown;
  register_path: string | null;
  sold_out: boolean | null;
  archived: boolean | null;
  not_open_yet: boolean | null;
  flagship: boolean | null;
  starts_at: string | null;
  ends_at: string | null;
  sort_order: number | null;
};

const COLUMNS =
  'slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, starts_at, ends_at, sort_order';

/** '2027-01-22T08:00:00+00:00' → '2027-01-22T08:00:00Z' (the catalog's format). */
export function toIso(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().replace('.000Z', 'Z');
}

function asTiers(v: unknown): TicketTier[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  return v.map((t: any) => ({
    id: String(t.id),
    label: String(t.label),
    priceCents: Number(t.priceCents),
    ...(t.opensAt ? { opensAt: String(t.opensAt) } : {}),
    ...(t.closesAt ? { closesAt: String(t.closesAt) } : {}),
  }));
}

function asDiscounts(v: unknown): DiscountCode[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  return v.map((d: any) => ({ code: String(d.code), label: String(d.label), percentOff: Number(d.percentOff) }));
}

/** One DB row → the CatalogEvent shape, with optional keys only when set. */
export function rowToCatalogEvent(r: CatalogRow): CatalogEvent | null {
  if (!r.slug || !r.title) return null;
  const tiers = asTiers(r.tiers);
  const discounts = asDiscounts(r.discounts);
  const startsAt = toIso(r.starts_at);
  const endsAt = toIso(r.ends_at);
  return {
    slug: r.slug,
    title: r.title,
    date: r.display_date ?? '',
    location: r.location ?? '',
    blurb: r.blurb ?? '',
    priceCents: Number(r.price_cents ?? 0),
    currency: r.currency || 'usd',
    ...(r.sold_out ? { soldOut: true } : {}),
    ...(tiers ? { tiers } : {}),
    ...(discounts ? { discounts } : {}),
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    ...(r.archived ? { archived: true } : {}),
    ...(r.register_path ? { registerPath: r.register_path } : {}),
    ...(r.not_open_yet ? { notOpenYet: true } : {}),
    ...(r.flagship ? { flagship: true } : {}),
  };
}

/** Catalog rows from Supabase, in sort order. [] on any problem; never throws. */
export async function getCatalogEventsFromDb(): Promise<CatalogEvent[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const { data, error } = await supabasePublic()
      .from('events')
      .select(COLUMNS)
      .eq('show_in_catalog', true)
      .eq('is_current', true)
      .order('sort_order', { ascending: true, nullsFirst: false });
    if (error || !Array.isArray(data)) return [];
    return (data as unknown as CatalogRow[])
      .map(rowToCatalogEvent)
      .filter((e): e is CatalogEvent => e !== null);
  } catch {
    return [];
  }
}

/** The live catalog: DB rows when there are any, else the hardcoded list. */
export const getCatalog = cache(async (): Promise<CatalogEvent[]> => {
  const rows = await getCatalogEventsFromDb();
  return rows.length ? rows : eventsCatalog;
});

/** One catalog event by slug from the live catalog. */
export async function getCatalogEventResolved(slug: string): Promise<CatalogEvent | undefined> {
  return (await getCatalog()).find((e) => e.slug === slug);
}
