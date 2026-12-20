// Unit tests for the pure parts of second-brain-rhythms (no network, no Supabase).
// Run from the repo root:
//   DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/
import { assert, assertEquals, assertFalse, assertStringIncludes } from "jsr:@std/assert@1";
import {
  type Block,
  buildCountdownBlocks,
  buildPulseBlocks,
  buildSweeperBlocks,
  countdownRunKey,
  countdownsDue,
  dedupeEvents,
  etCalendarDaysUntil,
  etParts,
  type EventRow,
  fmtCount,
  fmtTrend,
  inWindow,
  isTrackedEvent,
  milestoneFor,
  pulseRunKey,
  scrub,
  staleSources,
  sweeperRunKey,
  upcomingEvents,
} from "../second-brain-rhythms/lib.ts";

const EMAILISH = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const blocksText = (b: Block[]) => JSON.stringify(b);

// ── New York windows across EST / EDT ───────────────────────────────────────

Deno.test("ET parts: winter is UTC-5, summer is UTC-4", () => {
  assertEquals(etParts(new Date("2027-01-04T14:00:00Z")), { date: "2027-01-04", weekday: 1, hour: 9, minute: 0 });
  assertEquals(etParts(new Date("2026-07-06T13:00:00Z")), { date: "2026-07-06", weekday: 1, hour: 9, minute: 0 });
  // 03:00 UTC Tuesday is still Monday evening in New York
  assertEquals(etParts(new Date("2027-01-05T03:00:00Z")).weekday, 1);
});

Deno.test("leadership_pulse: exactly one of the two Monday cron slots is in window", () => {
  // EST (January): 14:00 UTC is 9 AM, 13:00 UTC is 8 AM
  assert(inWindow("leadership_pulse", new Date("2027-01-04T14:00:00Z")));
  assertFalse(inWindow("leadership_pulse", new Date("2027-01-04T13:00:00Z")));
  // EDT (July): 13:00 UTC is 9 AM, 14:00 UTC is 10 AM
  assert(inWindow("leadership_pulse", new Date("2026-07-06T13:00:00Z")));
  assertFalse(inWindow("leadership_pulse", new Date("2026-07-06T14:00:00Z")));
  // Not on a Tuesday
  assertFalse(inWindow("leadership_pulse", new Date("2027-01-05T14:00:00Z")));
});

Deno.test("event_countdown: daily 9 AM ET in both offsets", () => {
  assert(inWindow("event_countdown", new Date("2027-01-07T14:00:00Z")));
  assertFalse(inWindow("event_countdown", new Date("2027-01-07T13:00:00Z")));
  assert(inWindow("event_countdown", new Date("2026-08-15T13:00:00Z")));
  assertFalse(inWindow("event_countdown", new Date("2026-08-15T14:00:00Z")));
});

Deno.test("freshness_sweeper: Wednesday 10 AM ET in both offsets", () => {
  assert(inWindow("freshness_sweeper", new Date("2027-01-06T15:00:00Z")));
  assertFalse(inWindow("freshness_sweeper", new Date("2027-01-06T14:00:00Z")));
  assert(inWindow("freshness_sweeper", new Date("2026-07-08T14:00:00Z")));
  assertFalse(inWindow("freshness_sweeper", new Date("2026-07-08T15:00:00Z")));
  assertFalse(inWindow("freshness_sweeper", new Date("2026-07-09T14:00:00Z")));
});

Deno.test("DST switch days: the 9 AM slot moves between the two UTC hours", () => {
  // 2027-03-14 (spring forward, Sunday): from then 13:00 UTC is 9 AM
  assert(inWindow("event_countdown", new Date("2027-03-14T13:00:00Z")));
  assert(inWindow("event_countdown", new Date("2027-03-13T14:00:00Z")));
  // 2026-11-01 (fall back, Sunday): from then 14:00 UTC is 9 AM
  assert(inWindow("event_countdown", new Date("2026-11-01T14:00:00Z")));
  assert(inWindow("event_countdown", new Date("2026-10-31T13:00:00Z")));
});

// ── run keys ────────────────────────────────────────────────────────────────

Deno.test("run_key formats", () => {
  assertEquals(pulseRunKey(new Date("2027-01-04T14:00:00Z")), "leadership_pulse:2027-01-04");
  // A forced run later in the week keys to that week's Monday, so it dedups with Monday's post
  assertEquals(pulseRunKey(new Date("2027-01-07T18:00:00Z")), "leadership_pulse:2027-01-04");
  // Sunday evening ET belongs to the previous week
  assertEquals(pulseRunKey(new Date("2027-01-11T02:00:00Z")), "leadership_pulse:2027-01-04");
  assertEquals(sweeperRunKey(new Date("2027-01-06T15:00:00Z")), "freshness_sweeper:2027-01-06");
  assertEquals(sweeperRunKey(new Date("2027-01-08T15:00:00Z")), "freshness_sweeper:2027-01-06");
  assertEquals(countdownRunKey("3f2c-uuid", 7), "event_countdown:3f2c-uuid:7d");
});

// ── milestones + catch-up ───────────────────────────────────────────────────

Deno.test("milestoneFor: exact milestones", () => {
  for (const m of [30, 14, 7, 3, 1]) assertEquals(milestoneFor(m), m);
});

Deno.test("milestoneFor: a missed day lands in the same milestone (catch-up)", () => {
  assertEquals(milestoneFor(29), 30);
  assertEquals(milestoneFor(13), 14);
  assertEquals(milestoneFor(6), 7);
  assertEquals(milestoneFor(5), 7);
  assertEquals(milestoneFor(2), 3);
  assertEquals(milestoneFor(31), null);
  assertEquals(milestoneFor(0), null);
  assertEquals(milestoneFor(-3), null);
});

const ev = (over: Partial<EventRow>): EventRow => ({
  id: "e1",
  title: "13Hacks 2027",
  starts_at: "2027-01-22T08:00:00Z",
  location: "Krutch Theater, Clark Kerr Campus, UC Berkeley",
  registration_url: null,
  status: "approved",
  is_current: true,
  ssa_id: null,
  ...over,
});

Deno.test("countdown: calendar days are counted in New York", () => {
  // 2027-01-22T08:00Z is Jan 22 03:00 ET; "now" Jan 15 9 AM ET -> 7 days
  assertEquals(etCalendarDaysUntil(new Date("2027-01-22T08:00:00Z"), new Date("2027-01-15T14:00:00Z")), 7);
});

Deno.test("countdown: fires once per milestone; a missed day still fires with the real days left", () => {
  const events = [ev({})];
  // 7 days out
  const due7 = countdownsDue(events, new Date("2027-01-15T14:00:00Z"));
  assertEquals(due7.length, 1);
  assertEquals(due7[0].milestone, 7);
  assertEquals(due7[0].daysLeft, 7);
  assertEquals(due7[0].runKey, "event_countdown:e1:7d");
  // the day after: same milestone + run key, so the run_key dedup suppresses a second post
  const due6 = countdownsDue(events, new Date("2027-01-16T14:00:00Z"));
  assertEquals(due6[0].runKey, "event_countdown:e1:7d");
  assertEquals(due6[0].daysLeft, 6);
  // the 14-day run was missed (cron down): 12 days out still posts the 14-day milestone, saying 12 days
  const due12 = countdownsDue(events, new Date("2027-01-10T14:00:00Z"));
  assertEquals(due12[0].milestone, 14);
  assertEquals(due12[0].daysLeft, 12);
  const { blocks } = buildCountdownBlocks(due12[0], "https://unitedsikhmovement.org");
  assertStringIncludes(blocksText(blocks), "12 days");
  // more than 30 days out: nothing
  assertEquals(countdownsDue(events, new Date("2026-12-20T14:00:00Z")).length, 0);
  // event day itself: nothing
  assertEquals(countdownsDue(events, new Date("2027-01-22T14:00:00Z")).length, 0);
});

Deno.test("tracked events: approved, pending national, catalog; never rejected, past, archived or not current", () => {
  assert(isTrackedEvent(ev({})));
  assert(isTrackedEvent(ev({ status: "pending", ssa_id: null })));
  assertFalse(isTrackedEvent(ev({ status: "pending", ssa_id: "chapter-1" })));
  assert(isTrackedEvent(ev({ status: "pending", ssa_id: "chapter-1", show_in_catalog: true })));
  assertFalse(isTrackedEvent(ev({ status: "rejected", show_in_catalog: true })));
  assertFalse(isTrackedEvent(ev({ is_current: false })));
  assertFalse(isTrackedEvent(ev({ archived: true })));
  assertFalse(isTrackedEvent(ev({ starts_at: null, show_in_catalog: true })));
  // past events drop out of the upcoming list
  assertEquals(upcomingEvents([ev({ starts_at: "2026-12-01T18:00:00Z" })], new Date("2026-12-20T14:00:00Z"), 30).length, 0);
});

Deno.test("dedupe: same title on the same day counts once and the catalog row wins", () => {
  const rows = dedupeEvents([
    ev({ id: "seed-row", starts_at: "2027-01-22T12:00:00Z" }),
    ev({ id: "catalog-row", starts_at: "2027-01-22T08:00:00Z", show_in_catalog: true }),
  ]);
  assertEquals(rows.length, 1);
  assertEquals(rows[0].id, "catalog-row");
});

// ── never invent numbers ────────────────────────────────────────────────────

Deno.test("failed counts render as unavailable, never 0", () => {
  assertEquals(fmtCount(null), "unavailable");
  assertEquals(fmtCount(0), "0");
  assertEquals(fmtTrend(null, 4), "unavailable");
  assertEquals(fmtTrend(5, null), "5 (prior week unavailable)");
  assertEquals(fmtTrend(5, 3), "5 (prior week 3, +2)");
  const { blocks } = buildPulseBlocks({
    weekOf: "2027-01-04",
    intake: [{ label: "Network signups", current: null, previous: null }],
    staged: { pending: null, editRequested: 0, queued: 1, published: 2, pendingItems: null },
    brain: { generated7d: null, saved7d: 3, openFlags: null },
    events: null,
    now: new Date("2027-01-04T14:00:00Z"),
  });
  const t = blocksText(blocks);
  assertStringIncludes(t, "Network signups:* unavailable");
  assertStringIncludes(t, "Pending approval: unavailable");
  assertStringIncludes(t, "Open review flags: unavailable");
});

// ── privacy: no email-like strings, no phones in any post ───────────────────

Deno.test("scrub removes every email (org ones included), phones and addresses", () => {
  const s = scrub("Ask jaspreet.k@gmail.com or info@unitedsikhmovement.org, call (510) 555-0199, 1200 Main Street");
  assertFalse(EMAILISH.test(s));
  assertFalse(/555-0199/.test(s));
  assertFalse(/Main Street/.test(s));
});

Deno.test("Block Kit output carries no email-like strings", () => {
  const now = new Date("2027-01-04T14:00:00Z");
  const leak = "contact harpreet@example.com / ops@unitedsikhmovement.org";
  const pulse = buildPulseBlocks({
    weekOf: "2027-01-04",
    intake: [{ label: "SSA applications", current: 3, previous: 1 }],
    staged: { pending: 1, editRequested: 0, queued: 0, published: 0, pendingItems: [{ page: "/about", section: "hero", summary: "Swap " + leak }] },
    brain: { generated7d: 4, saved7d: 2, openFlags: 1 },
    events: [ev({ title: "Kirtan night " + leak, location: leak })],
    now,
  });
  const countdown = buildCountdownBlocks(
    { event: ev({ title: leak, location: leak, registration_url: "mailto:someone@example.com" }), daysLeft: 3, milestone: 3, runKey: "k" },
    "https://unitedsikhmovement.org",
  );
  const sweeper = buildSweeperBlocks({
    weekOf: "2027-01-06",
    unknownTotal: 1,
    unknownItems: [{ id: "s1", title: "Notes " + leak, notion_database: "Programs", notion_url: "https://www.notion.so/abc" }],
    flagsTotal: 1,
    flags: [{ flag_type: "outdated", source_titles: ["Doc " + leak], created_at: "2026-12-01T00:00:00Z" }],
    staleTotal: 1,
    staleItems: [{ id: "s2", title: "Old " + leak, source_url: "https://user:pw@example.com/x", ageDays: 400 }],
    now,
  });
  for (const b of [pulse.blocks, countdown.blocks, sweeper.blocks]) {
    const t = blocksText(b);
    assertFalse(EMAILISH.test(t), "email-like string leaked: " + t.match(EMAILISH)?.[0]);
    assertFalse(t.includes("mailto:"));
  }
  for (const m of [pulse.text, countdown.text, sweeper.text]) assertFalse(EMAILISH.test(m));
});

Deno.test("braindump sources are labelled generically, not by title", () => {
  const { blocks } = buildSweeperBlocks({
    weekOf: "2027-01-06",
    unknownTotal: 1,
    unknownItems: [{ id: "b1", title: "Call with Simran Kaur", trust_level: "braindump", notion_database: null }],
    flagsTotal: 0,
    flags: [],
    staleTotal: 0,
    staleItems: [],
    now: new Date("2027-01-06T15:00:00Z"),
  });
  const t = blocksText(blocks);
  assertFalse(t.includes("Simran"));
  assertStringIncludes(t, "Braindump capture");
});

// ── freshness ───────────────────────────────────────────────────────────────

Deno.test("stale sources: captured_at, else updated_at, else last_synced_at; > 180 days", () => {
  const now = new Date("2027-01-06T15:00:00Z");
  const rows = staleSources([
    { id: "a", title: "A", captured_at: "2026-01-01T00:00:00Z", updated_at: "2026-12-30T00:00:00Z" }, // captured wins: stale
    { id: "b", title: "B", captured_at: null, updated_at: "2026-12-30T00:00:00Z", last_synced_at: "2025-01-01T00:00:00Z" }, // fresh
    { id: "c", title: "C", last_synced_at: "2026-03-01T00:00:00Z" }, // stale
    { id: "d", title: "D" }, // no date: left out
    { id: "e", title: "E", captured_at: "2026-07-10T00:00:00Z" }, // 180 days: not older than 180
  ], now);
  assertEquals(rows.map((r) => r.id), ["a", "c"]);
});
