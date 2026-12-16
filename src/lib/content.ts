// Typed, never-throwing readers for DB-managed site content.
//
// Every fetcher returns an empty array (or null for single rows) when Supabase
// isn't configured, the table doesn't exist yet (migration not applied), RLS
// denies the read, or anything else goes wrong — so pages can render their
// static fallbacks without try/catch. Uses the anon client: only rows RLS
// exposes publicly are visible.
//
// Column names below are the agreed shape for the content migration. Queries
// use `select('*')` and sort/filter in JS so a missing optional column
// (sort_order, published, …) degrades gracefully instead of erroring.
import { supabasePublic } from '@/lib/supabase-public';
import { SSA_PUBLIC_COLUMNS } from '@/lib/ssa-columns';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import type { SSA } from '@/lib/types';

type Base = { id: string; created_at?: string | null; updated_at?: string | null };
type Orderable = { sort_order?: number | null; published?: boolean | null };

export type PageSection = Base & Orderable & {
  page: string;          // e.g. 'home', 'about'
  section_key: string;   // e.g. 'hero', 'mission'
  title: string | null;
  subtitle?: string | null;
  body: string | null;
  image_url?: string | null;
  cta_label?: string | null;
  cta_href?: string | null;
  data?: Record<string, unknown> | null;
};

export type Announcement = Base & Orderable & {
  title: string;
  body: string | null;
  link_url?: string | null;
  link_label?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  ssa_id?: string | null; // null = network-wide
};

export type Faq = Base & Orderable & {
  question: string;
  answer: string;
  category?: string | null;
};

export type ProgramContent = Base & Orderable & {
  slug: string;
  title: string;
  summary?: string | null;
  body?: string | null;
  image_url?: string | null;
  cta_label?: string | null;
  cta_href?: string | null;
};

export type TeamMember = Base & Orderable & {
  name: string;
  role?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  group?: string | null; // e.g. 'board', 'staff'
  email?: string | null;
  linkedin_url?: string | null;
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

export async function getPageSections(page?: string): Promise<PageSection[]> {
  const rows = await fetchRows<PageSection>('page_sections', (q) => (page ? q.eq('page', page) : q));
  return bySortOrder(visible(rows));
}

/** One section by page + key, or null. */
export async function getPageSection(page: string, sectionKey: string): Promise<PageSection | null> {
  const rows = await getPageSections(page);
  return rows.find((s) => s.section_key === sectionKey) ?? null;
}

export async function getAnnouncements(opts: { ssaId?: string | null; limit?: number } = {}): Promise<Announcement[]> {
  const now = Date.now();
  const rows = await fetchRows<Announcement>('announcements');
  const active = visible(rows).filter((a) => {
    if (a.starts_at && new Date(a.starts_at).getTime() > now) return false;
    if (a.ends_at && new Date(a.ends_at).getTime() < now) return false;
    if (opts.ssaId !== undefined && a.ssa_id != null && a.ssa_id !== opts.ssaId) return false;
    return true;
  });
  const sorted = bySortOrder(active).sort((a, b) => {
    // Newest first unless an explicit sort_order was set.
    if ((a.sort_order ?? 0) !== (b.sort_order ?? 0)) return 0;
    return (b.created_at ?? '').localeCompare(a.created_at ?? '');
  });
  return opts.limit ? sorted.slice(0, opts.limit) : sorted;
}

export async function getFaqs(category?: string): Promise<Faq[]> {
  const rows = await fetchRows<Faq>('faqs', (q) => (category ? q.eq('category', category) : q));
  return bySortOrder(visible(rows));
}

export async function getProgramsContent(): Promise<ProgramContent[]> {
  return bySortOrder(visible(await fetchRows<ProgramContent>('programs_content')));
}

export async function getProgramContent(slug: string): Promise<ProgramContent | null> {
  const rows = await fetchRows<ProgramContent>('programs_content', (q) => q.eq('slug', slug));
  return visible(rows)[0] ?? null;
}

export async function getTeamMembers(group?: string): Promise<TeamMember[]> {
  const rows = await fetchRows<TeamMember>('team_members', (q) => (group ? q.eq('group', group) : q));
  return bySortOrder(visible(rows));
}

/** Upcoming (default) or past events straight from the `events` table. */
export async function getEvents(
  opts: { ssaId?: string | null; upcoming?: boolean; limit?: number } = {},
): Promise<ContentEvent[]> {
  const { ssaId, upcoming = true, limit = 100 } = opts;
  const nowIso = new Date().toISOString();
  const rows = await fetchRows<ContentEvent>('events', (q) => {
    let query = upcoming ? q.gte('starts_at', nowIso) : q.lt('starts_at', nowIso);
    if (ssaId) query = query.eq('ssa_id', ssaId);
    return query.order('starts_at', { ascending: upcoming }).limit(limit);
  });
  // Hide events awaiting approval; `status` may not exist before migration 005.
  return rows.filter((e) => e.status !== 'pending');
}

/** Chapters live in the `ssas` table (public columns only — never `pin`). */
export async function getChapters(): Promise<SSA[]> {
  return fetchRows<SSA>('ssas', (q) => q.neq('status', 'inactive').order('name'), SSA_PUBLIC_COLUMNS);
}

export async function getChapterBySlug(slug: string): Promise<SSA | null> {
  const rows = await fetchRows<SSA>('ssas', (q) => q.eq('slug', slug).limit(1), SSA_PUBLIC_COLUMNS);
  return rows[0] ?? null;
}
