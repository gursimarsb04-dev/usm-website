import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { applyOptimistic, approveBlock, blanks, covers, filterPosts, groupPosts, NO_FILTERS, postDay, postedBetween, postsContext, shippedVsPlanned, topPosts, type Post } from '../../src/lib/posts.ts';

const post = (p: Partial<Post>): Post => ({
  id: p.title ?? 'x', url: 'https://app.notion.com/p/x', title: 'x', status: 'Draft', platform: 'Instagram', format: 'Reel', pillar: '',
  date: '2027-01-04', copy: 'Copy', asset_link: null, tracking_link: null, post_link: null, needs_sikhi_review: false, collab: '', notes: '',
  drafted_by: 'AI', tier: '', reach: null, shares: null, saves: null, clicks: null, signups: null, ...p,
});

Deno.test('filters combine, and a date range keeps undated posts', () => {
  const rows = [post({ title: 'a' }), post({ title: 'b', platform: 'Blog' }), post({ title: 'c', date: null }), post({ title: 'd', date: '2027-02-01', needs_sikhi_review: true })];
  const t = (f: Partial<typeof NO_FILTERS>) => filterPosts(rows, { ...NO_FILTERS, ...f }).map((p) => p.title);
  assertEquals(t({}), ['a', 'b', 'c', 'd']);
  assertEquals(t({ platform: 'Instagram', to: '2027-01-31' }), ['a', 'c']);
  assertEquals(t({ sikhi: true }), ['d']);
});

Deno.test('groups run soonest first, posted newest first', () => {
  const g = groupPosts([
    post({ title: 'late', date: '2027-01-09' }), post({ title: 'none', date: null }), post({ title: 'soon', date: '2027-01-02' }),
    post({ title: 'old', status: 'Posted', date: '2026-11-01' }), post({ title: 'new', status: 'Posted', date: '2026-12-01' }),
  ]);
  assertEquals(g.Draft.map((p) => p.title), ['soon', 'late', 'none']);
  assertEquals(g.Posted.map((p) => p.title), ['new', 'old']);
});

Deno.test('the approve button explains itself', () => {
  const viewer = { name: 'G', director: true, sikhi_reviewer: false };
  assertEquals(approveBlock(post({}), { viewer, sikhi_reviewers: 0 }), null);
  assertStringIncludes(approveBlock(post({ needs_sikhi_review: true }), { viewer, sikhi_reviewers: 0 })!, 'no Sikhi reviewer has been named yet');
  assertStringIncludes(approveBlock(post({ needs_sikhi_review: true }), { viewer, sikhi_reviewers: 1 })!, 'only a named Sikhi reviewer');
  assertEquals(approveBlock(post({ needs_sikhi_review: true }), { viewer: { ...viewer, sikhi_reviewer: true }, sikhi_reviewers: 1 }), null);
  assertStringIncludes(approveBlock(post({ copy: ' ' }), { viewer, sikhi_reviewers: 0 })!, 'Add the copy');
});

Deno.test('placeholders the drafter left are listed once', () => {
  assertEquals(blanks('This week it is [Chapter] at [School]. Go [Chapter]! []'), ['[Chapter]', '[School]']);
});

Deno.test('shipped vs planned: Monday weeks, dropped posts left out', () => {
  const rows = [
    post({ date: '2026-12-21', status: 'Posted' }), post({ date: '2026-12-27' }), post({ date: '2026-12-20', status: 'Posted' }),
    post({ date: '2026-12-22', status: 'Dropped' }), post({ date: '2027-01-31' }), post({ date: null }),
  ];
  const r = Object.fromEntries(shippedVsPlanned(rows, '2026-12-25').map((x) => [x.label, [x.from, x.to, x.shipped, x.planned]]));
  assertEquals(r['This week'], ['2026-12-21', '2026-12-27', 1, 2]);
  assertEquals(r['Last week'], ['2026-12-14', '2026-12-20', 1, 1]);
  assertEquals(r['This month'], ['2026-12-01', '2026-12-31', 2, 3]);
  assertEquals(r['Next month'], ['2027-01-01', '2027-01-31', 0, 1]);
  assertEquals(r['Last month'], ['2026-11-01', '2026-11-30', 0, 0]);
});

Deno.test('top posts rank by shares plus saves per 1,000 reach; no reach, no rank', () => {
  const t = topPosts([
    post({ title: 'big', status: 'Posted', reach: 10000, shares: 50, saves: 50 }),
    post({ title: 'small', status: 'Posted', reach: 1000, shares: 20, saves: null }),
    post({ title: 'unlogged', status: 'Posted' }), post({ title: 'zero', status: 'Posted', reach: 0, shares: 5 }),
  ]);
  assertEquals(t.map((x) => [x.post.title, x.score]), [['small', 20], ['big', 10]]);
});

Deno.test('optimistic result keeps what the action did not touch', () => {
  const p = post({ status: 'Approved', post_link: null });
  assertEquals(applyOptimistic(p, 'posted', {}).post_link, null);
  assertEquals(applyOptimistic(p, 'posted', { link: 'https://x.org' }), { ...p, status: 'Posted', post_link: 'https://x.org' });
  assertEquals(applyOptimistic(p, 'results', { results: { reach: 5 } }).reach, 5);
});

Deno.test('Ask context lists what is on screen, with the copy only when a few posts are showing', () => {
  assertEquals(postsContext([post({ title: 'A' })]), '- 2027-01-04 Instagram Reel: "A" (Draft)\n  Copy: Copy');
  assertEquals(postsContext([1, 2, 3, 4].map((n) => post({ title: String(n) }))).includes('Copy:'), false);
});

Deno.test('only posted rows dated inside the window count', () => {
  const rows = [
    post({ title: 'first', status: 'Posted', date: '2026-09-27' }), post({ title: 'today', status: 'Posted', date: '2026-12-25' }),
    post({ title: 'early', status: 'Posted', date: '2026-09-26' }), post({ title: 'future', status: 'Posted', date: '2027-01-01' }),
    post({ title: 'undated', status: 'Posted', date: null }), post({ title: 'draft', date: '2026-12-01' }),
  ];
  assertEquals(postedBetween(rows, '2026-09-27', '2026-12-25').map((p) => p.title), ['first', 'today']);
});

Deno.test('the browser filters on its own only when it holds every matching row', () => {
  const all = { ...NO_FILTERS, from: '2026-09-01' };
  assertEquals(covers(all, false, { ...all, platform: 'Blog', to: '2026-12-01' }), true);
  assertEquals(covers(all, false, { ...all, from: '2026-08-01' }), false);
  assertEquals(covers(all, true, { ...all, from: '2026-11-01' }), false, 'a cut-off list may be missing later rows');
  assertEquals(covers(all, true, all), true);
  assertEquals(covers({ ...all, platform: 'Blog', to: '2026-12-01' }, false, all), false, 'clearing a filter needs the rest');
});

Deno.test('a publish time counts on its Pacific day', () => {
  assertEquals([postDay('2026-12-25'), postDay(null)], ['2026-12-25', null]);
  assertEquals(postDay('2027-01-01T01:30:00.000-05:00'), '2026-12-31'); // 10:30 PM Pacific
  assertEquals(postDay('2026-12-26T07:59:00.000Z'), '2026-12-25');
  const late = post({ status: 'Posted', date: '2026-12-26T02:00:00.000-05:00' });
  assertEquals(postedBetween([late], '2026-12-25', '2026-12-25').length, 1);
  assertEquals(filterPosts([late], { ...NO_FILTERS, to: '2026-12-25' }).length, 1);
});

Deno.test('a post marked Posted for a later day is planned, not shipped', () => {
  const rows = [post({ status: 'Posted', date: '2026-12-24' }), post({ status: 'Posted', date: '2026-12-27' }), post({ status: 'Posted', date: '2027-01-10' })];
  const r = Object.fromEntries(shippedVsPlanned(rows, '2026-12-25').map((x) => [x.label, [x.shipped, x.planned]]));
  assertEquals([r['This week'], r['This month'], r['Next month']], [[1, 2], [1, 2], [0, 1]]);
});
