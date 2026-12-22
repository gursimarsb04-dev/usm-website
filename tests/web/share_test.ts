import { assertEquals } from 'jsr:@std/assert@1';
import { hashShareToken, isShareToken, newShareToken, shareableMetrics, shareSpec } from '../../src/lib/share.ts';
import type { DashboardSpec } from '../../src/lib/dashboard-spec.ts';

const spec: DashboardSpec = {
  version: 1,
  title: 'For funders',
  widgets: [
    { type: 'stat', metric: 'active_chapters', href: '/portal/chapters' },
    { type: 'stat', metric: 'grant_dollars_awarded' },
    { type: 'gap_list', metric: 'gap_grants_no_owner', by: 'grant_id', row_href: '/portal/grants/{key}', action: 'assign_grant_to_me' },
  ],
};

Deno.test('tokens are url-safe and hash to 64 hex chars', () => {
  const t = newShareToken();
  assertEquals(isShareToken(t), true);
  assertEquals(/^[0-9a-f]{64}$/.test(hashShareToken(t)), true);
  assertEquals(hashShareToken(t), hashShareToken(t));
  assertEquals(isShareToken('../etc'), false);
});

Deno.test('only public_safe or listed metrics are shared, without links or actions', () => {
  const allowed = shareableMetrics(spec, new Set(['active_chapters']), ['grant_dollars_awarded']);
  assertEquals(Array.from(allowed).sort(), ['active_chapters', 'grant_dollars_awarded']);
  const s = shareSpec(spec, allowed);
  assertEquals(s.widgets.map((w) => w.metric), ['active_chapters', 'grant_dollars_awarded']);
  assertEquals(s.widgets[0].href, undefined);
  assertEquals(shareSpec(spec, shareableMetrics(spec, new Set(), [])).widgets.length, 0);
});
