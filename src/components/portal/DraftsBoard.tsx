'use client';
import { useMemo, useRef, useState } from 'react';
import EmptyState from '@/components/EmptyState';
import { AskPageContext } from './AskUsm';
import PostCard from './PostCard';
import {
  applyOptimistic, covers, filterPosts, groupPosts, NO_FILTERS, PLATFORMS, postsContext, STATUS_GROUPS,
  type Post, type PostAction, type PostFilters, type PostInput, type PostList,
} from '@/lib/posts';
import { fmtAsOf } from '@/lib/metrics-format';

// Kept here, not in the card: approving moves a card to another section, which mounts it afresh.
export type CardNote = { ok: boolean; text: string };
export type Act = (post: Post, action: PostAction, input?: PostInput) => Promise<boolean>;

const field = 'mt-1 block w-full min-h-[40px] rounded-btn border border-teal/20 bg-white px-3 py-2 text-sm text-ink';

async function call(body: Record<string, unknown>) {
  const res = await fetch('/api/portal/posts', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  const data = res ? await res.json().catch(() => ({})) : {};
  return { ok: !!res?.ok, data, error: (data.error as string | undefined) ?? 'Could not reach the server. Check your connection and try again.' };
}

export default function DraftsBoard({ initial, today, loadedFrom }: { initial: PostList; today: string; loadedFrom: string }) {
  const [list, setList] = useState(initial);
  // Without a start date the page goes back as far as the first load did.
  const asLoaded = (f: PostFilters): PostFilters => ({ ...f, from: f.from || loadedFrom });
  const [scope, setScope] = useState<PostFilters>(asLoaded(NO_FILTERS));
  const request = useRef(0);
  const [filters, setFilters] = useState<PostFilters>(NO_FILTERS);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, CardNote | null>>({});

  const platforms = useMemo(() => Array.from(new Set([...PLATFORMS, ...list.posts.map((p) => p.platform).filter(Boolean)])), [list.posts]);
  const shown = useMemo(() => filterPosts(list.posts, filters), [list.posts, filters]);
  const groups = useMemo(() => groupPosts(shown), [shown]);
  const filtering = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  // Ask USM reads the open work first; the agent only takes a few thousand characters.
  const context = useMemo(() => postsContext(STATUS_GROUPS.flatMap((g) => groups[g.status])), [groups]);

  async function refresh(f: PostFilters = filters) {
    const want = asLoaded(f);
    const mine = ++request.current;
    setLoading(true);
    setLoadError(null);
    const r = await call({ action: 'list', from: want.from, to: want.to || undefined, platform: want.platform || undefined, sikhi: want.sikhi || undefined });
    if (mine !== request.current) return; // a newer filter is already loading
    setLoading(false);
    if (!r.ok) return setLoadError(r.error);
    setList(r.data as PostList);
    setScope(want);
  }

  function setFilter(patch: Partial<PostFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    // An answer to the previous filter must not replace the list now, whatever this filter needs.
    request.current++;
    setLoading(false);
    setLoadError(null);
    // Filter what is already here when that is enough; ask Notion when it is not.
    if (!covers(scope, list.truncated, asLoaded(next))) refresh(next);
  }

  const put = (post: Post) => setList((l) => ({ ...l, posts: l.posts.map((p) => (p.id === post.id ? post : p)) }));

  const act: Act = async (post, action, input) => {
    const next = applyOptimistic(post, action, input ?? {});
    // Show the change at once and put it back if Notion refuses. The exception is a form that would
    // move the card to another section: that waits for the answer, so nothing typed is lost.
    if (!input || next.status === post.status) put(next);
    setBusy((x) => ({ ...x, [post.id]: true }));
    setNotes((x) => ({ ...x, [post.id]: null }));
    const r = await call({ action, id: post.id, base_copy: post.copy, ...input });
    setBusy((x) => ({ ...x, [post.id]: false }));
    const note = (ok: boolean, text: string) => setNotes((x) => ({ ...x, [post.id]: { ok, text } }));
    if (!r.ok) {
      put(post);
      note(false, r.error);
      return false;
    }
    put(r.data.post as Post);
    if (r.data.flagged) note(true, 'The copy uses Gurbani or Sikhi terms, so this post now needs Sikhi review.');
    else if (r.data.sent_back) note(true, 'Saved. The new copy needs Sikhi review, so this went back to Draft.');
    else if (r.data.logged === false) note(true, 'Saved in Notion. The log entry could not be closed, so it shows as not confirmed below.');
    return true;
  };

  return (
    <div>
      <AskPageContext label={`${shown.length} post${shown.length === 1 ? '' : 's'} shown`} text={`Content Calendar posts on screen (${shown.length}), today is ${today}:\n${context}`} />

      <fieldset className="rounded-panel border border-rule bg-white p-4">
        <legend className="sr-only">Filter posts</legend>
        <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
          <label className="col-span-2 text-xs font-semibold text-muted lg:col-span-1">Platform
            <select className={field} value={filters.platform} onChange={(e) => setFilter({ platform: e.target.value })}>
              <option value="">All platforms</option>
              {platforms.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-semibold text-muted">From
            <input type="date" className={field} value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value })} />
          </label>
          <label className="min-w-0 text-xs font-semibold text-muted">To
            <input type="date" className={field} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} />
          </label>
          {list.viewer.director && (
            <label className="flex min-h-[40px] items-center gap-2 text-sm text-ink">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={filters.sikhi} onChange={(e) => setFilter({ sikhi: e.target.checked })} />
              Needs Sikhi review
            </label>
          )}
          {filtering && (
            <button type="button" onClick={() => setFilter(NO_FILTERS)} className="min-h-[40px] text-left text-sm font-semibold text-brand hover:underline">Clear filters</button>
          )}
        </div>
      </fieldset>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 text-xs text-muted" aria-live="polite">
        <span>Source: Notion, USM Content Calendar, as of {fmtAsOf(list.fetched_at)}</span>
        <button type="button" disabled={loading} onClick={() => refresh()} className="min-h-[32px] font-semibold text-brand hover:underline disabled:opacity-60">
          {loading ? 'Refreshing' : 'Refresh'}
        </button>
        {list.truncated && <span className="text-amber-800">Only the first 500 posts that match are shown. Narrow the filters to see the rest.</span>}
        {loadError && <span className="text-red-700">{loadError}</span>}
      </p>

      {!shown.length && (
        <EmptyState className="mt-6" title={filtering ? 'No posts match these filters' : 'Nothing here yet'}
          body={filtering ? 'Clear the filters to see everything.' : list.viewer.director ? 'Use /draft in Slack to have posts drafted into the Content Calendar.' : 'Posts that need Sikhi review will appear here.'} />
      )}

      {STATUS_GROUPS.map((g) => {
        const rows = groups[g.status];
        if (!rows.length && (!g.empty || !shown.length || !list.viewer.director)) return null;
        const cards = (
          <ul className="mt-4 grid items-start gap-4 xl:grid-cols-2">
            {rows.map((p) => <PostCard key={p.id} post={p} list={list} today={today} act={act} busy={!!busy[p.id]} note={notes[p.id] ?? null} />)}
          </ul>
        );
        if (g.status === 'Idea' || g.status === 'Dropped') {
          return (
            <details key={g.status} className="mt-10">
              <summary className="cursor-pointer font-display text-xl font-bold text-teal">{g.title} ({rows.length})</summary>
              {cards}
            </details>
          );
        }
        return (
          <section key={g.status} className="mt-10" aria-label={g.title}>
            <h2 className="border-t border-ink pt-3 font-display text-xl font-bold text-teal">{g.title} <span className="font-semibold text-muted">({rows.length})</span></h2>
            {rows.length ? cards : <p className="mt-2 text-sm text-muted">{g.empty}</p>}
          </section>
        );
      })}
    </div>
  );
}
