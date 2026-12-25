// Never-throwing loaders for the DB-driven content in migration 018:
// national catalog events, blog posts and placement-based announcements.
//
// Each reads with the anon client (RLS decides what's public: approved +
// current events, published + current posts, published + current
// announcements in their time window) and returns null on ANY problem:
// Supabase not configured, migration not applied, RLS denial, network error
// or an empty result. Callers then use the in-repo data, so the site renders
// the same whether or not the migration has been applied.
//
// Server-only in practice (pages and route handlers); anon key only, never the
// service-role key.
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAnonKey, getSupabaseUrl, isSupabaseConfigured } from '@/lib/supabase-config';
import { eventsCatalog, type CatalogEvent } from '@/lib/events-catalog';
import type { NewsPost } from '@/lib/news-fallbacks';
import {
  catalogEventFromRow,
  newsPostFromRow,
  type BlogPostRow,
  type EventCatalogRow,
} from '@/lib/cms-map';

/** Data-cache tag on every CMS read; POST /api/revalidate clears it. */
export const CMS_TAG = 'cms-content';

// Anon client whose requests join Next's data cache for 60s under CMS_TAG, so
// an edit shows within about a minute, or at once after /api/revalidate.
// (Untagged, a cached response can outlive the page's own revalidation.)
export function cmsDb() {
  return createClient(getSupabaseUrl()!, getSupabaseAnonKey()!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, next: { revalidate: 60, tags: [CMS_TAG] } } as RequestInit),
    },
  });
}

const EVENT_COLUMNS =
  'slug, title, display_date, location, blurb, description, price_cents, currency, tiers, register_path, ' +
  'sold_out, archived, not_open_yet, closed_note, flagship, starts_at, ends_at';

const POST_COLUMNS =
  'slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, ' +
  'cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, sort_order';

/**
 * Catalog events from `events` (show_in_catalog), in sort_order, or null when
 * the DB can't supply any. Never selects `discounts`.
 */
export const getCatalogEventsFromDb = cache(async (): Promise<CatalogEvent[] | null> => {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await cmsDb()
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('show_in_catalog', true)
      .eq('is_current', true)
      .eq('status', 'approved')
      .order('sort_order', { ascending: true, nullsFirst: false });
    if (error || !Array.isArray(data) || data.length === 0) return null;
    const events = (data as unknown as EventCatalogRow[])
      .map(catalogEventFromRow)
      .filter((e): e is CatalogEvent => e !== null);
    return events.length ? events : null;
  } catch {
    return null;
  }
});

/** The catalog to display: DB rows when available, else src/lib/events-catalog.ts. */
export async function getDisplayCatalog(): Promise<CatalogEvent[]> {
  return (await getCatalogEventsFromDb()) ?? eventsCatalog;
}

export type DbPost = NewsPost & { rank: number | null };

/**
 * Published blog posts from `blog_posts`, or null when the DB can't supply
 * any. Ordered for display: posts without a sort_order (new ones) first,
 * newest first; then ranked posts in sort_order.
 */
export const getBlogPostsFromDb = cache(async (): Promise<DbPost[] | null> => {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await cmsDb()
      .from('blog_posts')
      .select(POST_COLUMNS)
      .eq('status', 'published')
      .eq('is_current', true)
      .order('sort_order', { ascending: true, nullsFirst: true })
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(1000);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return (data as unknown as (BlogPostRow & { sort_order: number | null })[])
      .filter((r) => r.slug && r.title && r.author)
      .map((r) => ({ ...newsPostFromRow(r), rank: r.sort_order ?? null }));
  } catch {
    return null;
  }
});

export type PlacedAnnouncement = { slug: string; title: string; body: string | null; linkUrl: string | null };

/**
 * The live public announcement for a site slot (e.g. 'home_hero_caption'), or
 * null. The newest edit wins when several rows target the same placement.
 */
export const getAnnouncementByPlacement = cache(
  async (placement: string): Promise<PlacedAnnouncement | null> => {
    if (!isSupabaseConfigured()) return null;
    try {
      const { data, error } = await cmsDb()
        .from('announcements')
        .select('slug, title, body, link_url, starts_at, ends_at, updated_at')
        .eq('placement', placement)
        .eq('audience', 'public')
        .eq('published', true)
        .eq('is_current', true)
        .order('updated_at', { ascending: false });
      if (error || !Array.isArray(data)) return null;
      const now = Date.now();
      const row = (data as any[]).find(
        (a) =>
          a.title &&
          (!a.starts_at || Date.parse(a.starts_at) <= now) &&
          (!a.ends_at || Date.parse(a.ends_at) >= now),
      );
      return row ? { slug: row.slug, title: row.title, body: row.body ?? null, linkUrl: row.link_url ?? null } : null;
    } catch {
      return null;
    }
  },
);
