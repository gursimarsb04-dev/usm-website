// Typed, never-throwing readers for DB-managed site content.
//
// Every fetcher returns an empty array (or null for single rows) when Supabase
// isn't configured, the table doesn't exist yet (migration not applied), RLS
// denies the read, or anything else goes wrong — so pages can render their
// static fallbacks without try/catch. Uses the anon client: only rows RLS
// exposes publicly are visible.
//
// Column names match migration 011_roles_content_dashboard.sql.
import { supabasePublic } from '@/lib/supabase-public';
import { SSA_PUBLIC_COLUMNS } from '@/lib/ssa-columns';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import type { SSA } from '@/lib/types';

type Base = { id: string; created_at?: string | null; updated_at?: string | null };
type Orderable = { sort_order?: number | null; published?: boolean | null };

export type PageSection = Base & Orderable & {
  slug: string;
  page_path: string; // e.g. '/', '/about'
  heading: string | null;
  body: string | null;
};

export type Announcement = Base & Orderable & {
  slug: string;
  title: string;
  body: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  /** A fixed spot on the site (e.g. 'home_hero_caption'), migration 018. */
  placement?: string | null;
  link_url?: string | null;
};

export type Faq = Base & Orderable & {
  slug: string;
  question: string;
  answer: string;
  category?: string | null;
};

export type ProgramContent = Base & Orderable & {
  slug: string;
  title: string;
  summary?: string | null;
  body?: string | null;
};

export type TeamMember = Base & Orderable & {
  slug: string;
  name: string;
  title_role?: string | null;
  bio?: string | null;
};

export type ContentEvent = Base & {
  ssa_id: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  registration_url: string | null;
  cover_photo_url: string | null;
  archive_summary: string | null;
  type?: string | null;
  status?: string | null;
  /** True for a USM national catalog event (migration 018). */
  show_in_catalog?: boolean | null;
};

function bySortOrder<T extends Orderable>(rows: T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.sort_order ?? 0) - (b.r.sort_order ?? 0) || a.i - b.i)
    .map(({ r }) => r);
}

function visible<T extends Orderable>(rows: T[]): T[] {
  return rows.filter((r) => r.published !== false);
}

async function fetchRows<T>(
  table: string,
  build?: (q: any) => any,
  columns = '*',
): Promise<T[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    let q: any = supabasePublic().from(table).select(columns);
    if (build) q = build(q);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return data as T[];
  } catch {
    return [];
  }
}

export async function getPageSections(pagePath?: string): Promise<PageSection[]> {
  const rows = await fetchRows<PageSection>('page_sections', (q) => {
    let query = q.eq('is_current', true);
    if (pagePath) query = query.eq('page_path', pagePath);
    return query;
  });
  return bySortOrder(visible(rows));
}

/** One section by page path + slug, or null. */
export async function getPageSection(pagePath: string, slug: string): Promise<PageSection | null> {
  const rows = await getPageSections(pagePath);
  return rows.find((s) => s.slug === slug) ?? null;
}

export async function getAnnouncements(opts: { limit?: number } = {}): Promise<Announcement[]> {
  const now = Date.now();
  const rows = await fetchRows<Announcement>('announcements', (q) => q.eq('is_current', true));
  const active = visible(rows).filter((a) => {
    // Rows with a placement are site copy (e.g. the homepage caption), not news.
    if (a.placement) return false;
    if (a.starts_at && new Date(a.starts_at).getTime() > now) return false;
    if (a.ends_at && new Date(a.ends_at).getTime() < now) return false;
    return true;
  });
  const sorted = active.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return opts.limit ? sorted.slice(0, opts.limit) : sorted;
}

/**
 * The current announcement for a fixed spot on the site (e.g.
 * 'home_hero_caption'), or null so the caller can use its hardcoded copy.
 * Before migration 018 the column doesn't exist, the query errors, and this
 * returns null. RLS already limits rows to published, current and in-window;
 * the same checks run here too.
 */
export async function getAnnouncementByPlacement(placement: string): Promise<Announcement | null> {
  const now = Date.now();
  const rows = await fetchRows<Announcement>('announcements', (q) =>
    q.eq('placement', placement).eq('is_current', true).order('updated_at', { ascending: false }).limit(5),
  );
  const live = visible(rows).filter((a) => {
    if (a.starts_at && new Date(a.starts_at).getTime() > now) return false;
    if (a.ends_at && new Date(a.ends_at).getTime() < now) return false;
    return Boolean(a.title?.trim());
  });
  return live[0] ?? null;
}

export async function getFaqs(category?: string): Promise<Faq[]> {
  const rows = await fetchRows<Faq>('faqs', (q) => {
    let query = q.eq('is_current', true);
    if (category) query = query.eq('category', category);
    return query;
  });
  return bySortOrder(visible(rows));
}

export async function getProgramsContent(): Promise<ProgramContent[]> {
  return bySortOrder(
    visible(await fetchRows<ProgramContent>('programs_content', (q) => q.eq('is_current', true))),
  );
}

export async function getProgramContent(slug: string): Promise<ProgramContent | null> {
  const rows = await fetchRows<ProgramContent>('programs_content', (q) =>
    q.eq('slug', slug).eq('is_current', true),
  );
  return visible(rows)[0] ?? null;
}

export async function getTeamMembers(): Promise<TeamMember[]> {
  return bySortOrder(
    visible(await fetchRows<TeamMember>('team_members', (q) => q.eq('is_current', true))),
  );
}

/**
 * Upcoming (default) or past events from `events`.
 * Public UI should show title / date / location only — descriptions from Notion
 * were internal planning notes and are seeded as null.
 */
export async function getEvents(
  opts: { ssaId?: string | null; upcoming?: boolean; limit?: number } = {},
): Promise<ContentEvent[]> {
  const { ssaId, upcoming = true, limit = 100 } = opts;
  const nowIso = new Date().toISOString();
  const rows = await fetchRows<ContentEvent>('events', (q) => {
    let query = q.eq('is_current', true);
    query = upcoming ? query.gte('starts_at', nowIso) : query.lt('starts_at', nowIso);
    if (ssaId) query = query.eq('ssa_id', ssaId);
    return query.order('starts_at', { ascending: upcoming }).limit(limit);
  });
  // Hide pending; also tolerate missing is_current column pre-012 (eq may error → []).
  // National catalog rows (migration 018) are listed by the catalog itself,
  // so they are skipped here to avoid showing an event twice.
  return rows.filter((e) => e.status !== 'pending' && !e.show_in_catalog);
}

/** Chapters live in the `ssas` table (public columns only — never `pin`). */
export async function getChapters(): Promise<SSA[]> {
  return fetchRows<SSA>(
    'ssas',
    (q) => q.eq('is_current', true).neq('status', 'inactive').order('name'),
    SSA_PUBLIC_COLUMNS,
  );
}

export async function getChapterBySlug(slug: string): Promise<SSA | null> {
  const rows = await fetchRows<SSA>(
    'ssas',
    (q) => q.eq('slug', slug).eq('is_current', true).limit(1),
    SSA_PUBLIC_COLUMNS,
  );
  return rows[0] ?? null;
}
