// Content Calendar posts for /portal/drafts and the marketing dashboard. Pure (no imports beyond
// date helpers) so it is unit tested. The rows live in Notion; the usm-marketing edge function
// (supabase/functions/usm-marketing/posts.ts) reads and writes them and enforces every rule here.
import { addDays, endOfWeek, shiftMonth, todayPT } from './work';

export type Post = {
  id: string; url: string; title: string; status: string; platform: string; format: string; pillar: string;
  date: string | null; copy: string; asset_link: string | null; tracking_link: string | null; post_link: string | null;
  needs_sikhi_review: boolean; collab: string; notes: string; drafted_by: string; tier: string;
  reach: number | null; shares: number | null; saves: number | null; clicks: number | null; signups: number | null;
};

/** The Pacific day a post goes out. Notion sends "2026-12-25", or a time with an offset when one is set. */
export function postDay(date: string | null): string | null {
  if (!date || /^\d{4}-\d{2}-\d{2}$/.test(date)) return date || null;
  const t = new Date(date);
  return Number.isNaN(t.getTime()) ? date.slice(0, 10) : todayPT(t);
}

export type PostList = {
  posts: Post[];
  truncated: boolean;
  fetched_at: string;
  viewer: { name: string; director: boolean; sikhi_reviewer: boolean };
  sikhi_reviewers: number;
};

export const POST_ACTIONS = ['approve', 'request_changes', 'edit_copy', 'schedule', 'posted', 'set_link', 'results', 'drop', 'restore'] as const;
export type PostAction = (typeof POST_ACTIONS)[number];

export const RESULT_FIELDS = [
  { key: 'reach', label: 'Reach' },
  { key: 'shares', label: 'Shares' },
  { key: 'saves', label: 'Saves' },
  { key: 'clicks', label: 'Link clicks' },
  { key: 'signups', label: 'Signups' },
] as const;
export type ResultKey = (typeof RESULT_FIELDS)[number]['key'];
export type Results = Partial<Record<ResultKey, number | null>>;

export type PostInput = { note?: string; copy?: string; link?: string; results?: Results };

/** Sections of the drafts page, in the order work moves. */
export const STATUS_GROUPS = [
  { status: 'Draft', title: 'Needs your decision', empty: 'No drafts waiting.' },
  { status: 'Approved', title: 'Approved, not scheduled', empty: 'Nothing approved and waiting to be scheduled.' },
  { status: 'Scheduled', title: 'Scheduled', empty: 'Nothing scheduled.' },
  { status: 'Posted', title: 'Posted', empty: 'Nothing posted in this range.' },
  { status: 'Idea', title: 'Ideas', empty: '' },
  { status: 'Dropped', title: 'Dropped', empty: '' },
] as const;

export const PLATFORMS = ['Instagram', 'LinkedIn', 'Blog', 'Email', 'YouTube', 'TikTok'];

export type PostFilters = { platform: string; from: string; to: string; sikhi: boolean };
export const NO_FILTERS: PostFilters = { platform: '', from: '', to: '', sikhi: false };

/** A date range keeps undated posts, so an idea without a date never disappears. */
export function filterPosts(posts: Post[], f: PostFilters): Post[] {
  return posts.filter((p) => {
    const day = postDay(p.date);
    return (!f.platform || p.platform === f.platform)
      && (!f.sikhi || p.needs_sikhi_review)
      && (!f.from || !day || day >= f.from)
      && (!f.to || !day || day <= f.to);
  });
}

/**
 * Can the browser answer this filter from the rows it holds? `scope` is the filter those rows were
 * loaded with. A cut-off list can only answer the exact filter it was loaded for.
 */
export function covers(scope: PostFilters, truncated: boolean, f: PostFilters): boolean {
  if (truncated) return scope.platform === f.platform && scope.sikhi === f.sikhi && scope.from === f.from && scope.to === f.to;
  return (!scope.platform || scope.platform === f.platform)
    && (!scope.sikhi || f.sikhi)
    && (!scope.from || (!!f.from && f.from >= scope.from))
    && (!scope.to || (!!f.to && f.to <= scope.to));
}

/** Soonest first; posted and dropped rows newest first. */
export function groupPosts(posts: Post[]): Record<string, Post[]> {
  const out: Record<string, Post[]> = {};
  for (const g of STATUS_GROUPS) {
    const rows = posts.filter((p) => p.status === g.status);
    rows.sort((a, b) => (postDay(a.date) ?? '9999').localeCompare(postDay(b.date) ?? '9999') || a.title.localeCompare(b.title));
    out[g.status] = g.status === 'Posted' || g.status === 'Dropped' ? rows.reverse() : rows;
  }
  return out;
}

/** [brackets] the drafter left for a person to fill in. */
export function blanks(copy: string): string[] {
  return Array.from(new Set(copy.match(/\[[^[\]\n]{2,120}\]/g) ?? []));
}

/** What the card should look like before Notion answers. */
export function applyOptimistic(p: Post, action: PostAction, input: PostInput): Post {
  switch (action) {
    case 'approve': return { ...p, status: 'Approved' };
    case 'request_changes': case 'restore': return { ...p, status: 'Draft' };
    case 'edit_copy': return { ...p, copy: input.copy ?? p.copy };
    case 'schedule': return { ...p, status: 'Scheduled' };
    case 'posted': return { ...p, status: 'Posted', post_link: input.link || p.post_link };
    case 'set_link': return { ...p, post_link: input.link || null };
    case 'results': return { ...p, ...input.results };
    case 'drop': return { ...p, status: 'Dropped' };
  }
}

/** Why this person cannot approve this post, or null when they can. */
export function approveBlock(p: Post, list: Pick<PostList, 'viewer' | 'sikhi_reviewers'>): string | null {
  if (!p.copy.trim()) return 'Add the copy before approving.';
  if (!p.needs_sikhi_review || list.viewer.sikhi_reviewer) return null;
  return list.sikhi_reviewers
    ? 'This post needs Sikhi review, so only a named Sikhi reviewer can approve it. It is in their Drafts page too.'
    : 'This post needs Sikhi review, and no Sikhi reviewer has been named yet. Once someone is added as a reviewer, they can approve it here.';
}

export const hasResults = (p: Post) => RESULT_FIELDS.some((f) => p[f.key] !== null);

// ── Marketing dashboard ────────────────────────────────────────────────────

/** (shares + saves) per 1,000 reach, the measure the weekly pulse uses. Null without reach. */
export const per1k = (p: Post) => (p.reach && p.reach > 0 ? (((p.shares ?? 0) + (p.saves ?? 0)) / p.reach) * 1000 : null);

/** Posted rows with a publish date from `from` to `to`, both days included. */
export const postedBetween = (posts: Post[], from: string, to: string) =>
  posts.filter((p) => {
    const day = postDay(p.date);
    return p.status === 'Posted' && !!day && day >= from && day <= to;
  });

export function topPosts(posts: Post[], limit = 5): { post: Post; score: number }[] {
  return posts
    .map((post) => ({ post, score: per1k(post) }))
    .filter((x): x is { post: Post; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score || (b.post.reach ?? 0) - (a.post.reach ?? 0))
    .slice(0, limit);
}

export type Shipped = { label: string; from: string; to: string; shipped: number; planned: number };

/** Posted rows out of every row not dropped, by publish date. Weeks run Monday to Sunday. */
export function shippedVsPlanned(posts: Post[], today: string): Shipped[] {
  const weekEnd = endOfWeek(today);
  const month = today.slice(0, 7);
  const monthRange = (m: string) => ({ from: `${m}-01`, to: addDays(`${shiftMonth(m, 1)}-01`, -1) });
  const ranges = [
    { label: 'Last week', from: addDays(weekEnd, -13), to: addDays(weekEnd, -7) },
    { label: 'This week', from: addDays(weekEnd, -6), to: weekEnd },
    { label: 'Last month', ...monthRange(shiftMonth(month, -1)) },
    { label: 'This month', ...monthRange(month) },
    { label: 'Next month', ...monthRange(shiftMonth(month, 1)) },
  ];
  return ranges.map((r) => {
    const planned = posts.filter((p) => {
      const day = postDay(p.date);
      return !!day && p.status !== 'Dropped' && day >= r.from && day <= r.to;
    }).length;
    // A row marked Posted with a date still to come has not shipped yet.
    return { ...r, planned, shipped: postedBetween(posts, r.from, r.to < today ? r.to : today).length };
  });
}

// ── Page context for Ask USM ───────────────────────────────────────────────

/** One line per visible post; the copy too when only a few are showing. */
export function postsContext(posts: Post[]): string {
  const few = posts.length <= 3;
  return posts.map((p) => [
    `- ${postDay(p.date) ?? 'no date'} ${[p.platform, p.format].filter(Boolean).join(' ')}: "${p.title}" (${p.status}${p.needs_sikhi_review ? ', needs Sikhi review' : ''})`,
    ...(few && p.copy ? [`  Copy: ${p.copy.slice(0, 900)}`] : []),
  ].join('\n')).join('\n');
}
