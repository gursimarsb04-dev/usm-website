// Published blog posts from Supabase (`blog_posts`, migration 018).
//
// Never throws: returns [] / null when Supabase isn't configured, the table
// doesn't exist yet, RLS hides the rows, or anything else fails, so
// src/lib/blog.ts falls back to the repo posts. The anon client only sees
// status = 'published' and is_current rows (RLS), and we filter the same way
// here in case a query ever runs with more rights.
import { supabasePublic } from '@/lib/supabase-public';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import { blogDrafts } from '@/lib/blog-drafts';
import type { NewsCategory, NewsPost } from '@/lib/news-fallbacks';

type PostRow = {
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
  cta: { heading?: string; body?: string } | null;
  faq: { q?: string; a?: string; flagged?: boolean }[] | null;
  sources: string[] | null;
  internal_links: string[] | null;
  keywords: string[] | null;
  cluster: string | null;
  is_humans_of_usm: boolean | null;
  status?: string | null;
  is_current?: boolean | null;
};

const COLUMNS =
  'slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current';

// Slugs of the published imports in src/lib/blog-drafts.ts. Those posts carry
// `draft: false` in the repo, while the other repo posts leave `draft` unset,
// and getAllPosts() sorts on that value. Keeping the same value for the DB
// copy keeps /news in exactly today's order (that sort treats false and unset
// differently; see the comment in src/lib/blog.ts).
const IMPORTED_PUBLISHED = new Set(blogDrafts.filter((p) => !p.draft).map((p) => p.slug));

/** 2026-09-24T00:00:00+00:00 → '2026-09-24'; other times → ISO 8601. */
export function toPublishedAt(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return undefined;
  const iso = d.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.replace('.000Z', 'Z');
}

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.length ? v.map((x) => String(x)) : undefined;

/** One DB row → the NewsPost shape the blog pages already render. */
export function rowToPost(r: PostRow): NewsPost | null {
  if (!r.slug || !r.title || !r.author) return null;
  const publishedAt = toPublishedAt(r.published_at);
  const faq = Array.isArray(r.faq) && r.faq.length
    ? r.faq.map((f) => ({ q: String(f.q ?? ''), a: String(f.a ?? ''), flagged: !!f.flagged }))
    : undefined;
  const sources = strings(r.sources);
  const internalLinks = strings(r.internal_links);
  const keywords = strings(r.keywords);
  return {
    slug: r.slug,
    title: r.title,
    ...(r.seo_title ? { seoTitle: r.seo_title } : {}),
    author: r.author,
    ...(r.category ? { category: r.category as NewsCategory } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(r.excerpt ? { excerpt: r.excerpt } : {}),
    ...(r.cover_image_url ? { coverImageUrl: r.cover_image_url } : {}),
    ...(r.cta?.heading ? { cta: { heading: String(r.cta.heading), body: String(r.cta.body ?? '') } } : {}),
    ...(r.is_humans_of_usm ? { isHumansOfUSM: true } : {}),
    ...(r.markdown ? { markdown: r.markdown } : {}),
    ...(Array.isArray(r.body) && r.body.length ? { body: r.body } : {}),
    ...(faq ? { faq } : {}),
    ...(sources ? { sources } : {}),
    ...(internalLinks ? { internalLinks } : {}),
    ...(keywords ? { keywords } : {}),
    ...(r.cluster ? { cluster: r.cluster } : {}),
    ...(IMPORTED_PUBLISHED.has(r.slug) ? { draft: false } : {}),
  };
}

const isLive = (r: PostRow) => (r.status ?? 'published') === 'published' && r.is_current !== false;

/** All published posts from Supabase. [] on any problem; never throws. */
export async function getBlogPostsFromDb(): Promise<NewsPost[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const { data, error } = await supabasePublic()
      .from('blog_posts')
      .select(COLUMNS)
      .eq('status', 'published')
      .eq('is_current', true)
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('slug', { ascending: true })
      .limit(1000);
    if (error || !Array.isArray(data)) return [];
    return (data as unknown as PostRow[])
      .filter(isLive)
      .map(rowToPost)
      .filter((p): p is NewsPost => p !== null);
  } catch {
    return [];
  }
}

/** One published post by slug, or null. Never throws. */
export async function getBlogPostFromDb(slug: string): Promise<NewsPost | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await supabasePublic()
      .from('blog_posts')
      .select(COLUMNS)
      .eq('slug', slug)
      .eq('status', 'published')
      .eq('is_current', true)
      .limit(1);
    if (error || !Array.isArray(data) || !data.length) return null;
    const row = data[0] as unknown as PostRow;
    return isLive(row) ? rowToPost(row) : null;
  } catch {
    return null;
  }
}
