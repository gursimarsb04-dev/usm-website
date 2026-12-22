// Pulse "Key numbers" from metric_snapshots, plus checks that metrics/ (manifest + SQL views), migration
// 021 and the website's fallback copy agree with each other.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildPulseBlocks, fmtMetric, type MetricDefRow, pickMetricLines, type SnapshotRow } from "../second-brain-rhythms/lib.ts";

const NOW = new Date("2026-12-21T15:00:00Z"); // fall 2026, school year 2026-27
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const DEFS: MetricDefRow[] = [
  { key: "grant_dollars_awarded", label: "Grant dollars awarded", unit: "usd", freshness_hours: 2 },
  { key: "students_reached", label: "Students reached at USM events", unit: "people", freshness_hours: 26 },
  { key: "events_this_term", label: "Events this term", unit: "count", freshness_hours: 26 },
  { key: "active_chapters", label: "Active chapters", unit: "count", freshness_hours: 26 },
  { key: "mailchimp_list_size", label: "Mailchimp list size", unit: "count", freshness_hours: 26 },
];

const SNAPS: SnapshotRow[] = [
  { metric_key: "students_reached", period: "2025-26", dims: {}, value: 1778, computed_at: hoursAgo(3) },
  { metric_key: "students_reached", period: "2026-27", dims: {}, value: 40, computed_at: hoursAgo(3) },
  { metric_key: "students_reached", period: "fall-2026", dims: {}, value: 40, computed_at: hoursAgo(3) },
  { metric_key: "events_this_term", period: "spring-2026", dims: {}, value: 12, computed_at: hoursAgo(3) },
  { metric_key: "events_this_term", period: "fall-2026", dims: {}, value: 2, computed_at: hoursAgo(3) },
  { metric_key: "active_chapters", period: "2025-26", dims: {}, value: 38, computed_at: hoursAgo(3) },
  { metric_key: "active_chapters", period: "2026-27", dims: {}, value: 41, computed_at: hoursAgo(3) },
  { metric_key: "grant_dollars_awarded", period: "all", dims: {}, value: "8500.00", computed_at: hoursAgo(5) },
  { metric_key: "grant_dollars_awarded", period: "all", dims: { stage: "awarded" }, value: 7000, computed_at: hoursAgo(5) },
  { metric_key: "mailchimp_list_size", period: "all", dims: {}, value: null, computed_at: hoursAgo(1) },
];

Deno.test("pickMetricLines: current term, current school year, newest period, fixed order", () => {
  const lines = pickMetricLines(DEFS, SNAPS, NOW);
  assertEquals(lines.map((l) => [l.label, l.period, l.value]), [
    ["Students reached at USM events", "2026-27", 40],
    ["Events this term", "fall-2026", 2],
    ["Active chapters", "2026-27", 41],
    ["Grant dollars awarded", "all", 8500],
    ["Mailchimp list size", "all", null],
  ]);
});

Deno.test("stale and unavailable metrics say so; dollars are formatted; missing rows are not zero", () => {
  const lines = pickMetricLines(DEFS, SNAPS, NOW);
  const dollars = lines.find((l) => l.unit === "usd")!;
  assert(dollars.stale);
  assertEquals(fmtMetric(dollars), "• *Grant dollars awarded:* $8,500 _stale, as of Dec 21_");
  assertEquals(fmtMetric(lines.find((l) => l.label === "Mailchimp list size")!), "• *Mailchimp list size:* unavailable");
  const none = pickMetricLines([{ key: "events_this_term", label: "Events this term", unit: "count", freshness_hours: 26 }], [], NOW);
  assertEquals(fmtMetric(none[0]), "• *Events this term (fall-2026):* unavailable");
});

Deno.test("buildPulseBlocks: Key numbers section first; omitted when metrics are not passed", () => {
  const base = {
    weekOf: "2026-12-21",
    intake: [],
    staged: { pending: 0, editRequested: 0, queued: 0, published: 0, pendingItems: [] },
    brain: { generated7d: 0, saved7d: 0, openFlags: 0 },
    events: [],
    now: NOW,
  };
  const withMetrics = buildPulseBlocks({ ...base, metrics: pickMetricLines(DEFS, SNAPS, NOW) });
  assertStringIncludes(withMetrics.blocks[1].text.text, "*Key numbers*");
  assertStringIncludes(withMetrics.blocks[1].text.text, "Active chapters (2026-27):* 41");
  const failed = buildPulseBlocks({ ...base, metrics: null });
  assertStringIncludes(failed.blocks[1].text.text, "_Unavailable_");
  const without = buildPulseBlocks(base);
  assert(!JSON.stringify(without.blocks).includes("Key numbers"));
});

// ── metrics/ ⇄ migration 021 ⇄ site fallbacks ─────────────────────────────

const ROOT = new URL("../../../", import.meta.url);
const read = (p: string) => Deno.readTextFileSync(new URL(p, ROOT));
// Metrics are added by 021 and later migrations; check against all of them together.
const MIGRATION = Array.from(Deno.readDirSync(new URL("supabase/migrations/", ROOT)))
  .map((e) => e.name).filter((n) => n.endsWith(".sql") && n >= "021").sort()
  .map((n) => read("supabase/migrations/" + n)).join("\n");
const MANIFEST = JSON.parse(read("metrics/manifest.json")) as {
  metrics: Array<{ key: string; source_kind: string; view?: string; source_key?: string; public_safe: boolean }>;
};

Deno.test("every SQL metric view in metrics/sql appears verbatim in a migration", () => {
  for (const m of MANIFEST.metrics.filter((x) => x.source_kind === "sql")) {
    const sql = read("metrics/sql/" + m.key + ".sql").trim();
    assert(MIGRATION.includes(sql), "metrics/sql/" + m.key + ".sql differs from the migration");
    assertStringIncludes(sql, "view public." + m.view);
  }
});

Deno.test("every manifest metric is seeded in a migration with the same source and public flag", () => {
  for (const m of MANIFEST.metrics) {
    const re = new RegExp("\\('" + m.key + "',[^\\n]*\\n?");
    const line = MIGRATION.match(re)?.[0] ?? "";
    assert(line, m.key + " not seeded");
    assertStringIncludes(line, "'" + m.source_kind + "'");
    if (m.view) assertStringIncludes(line, "'" + m.view + "'");
    if (m.source_key) assertStringIncludes(line, "'" + m.source_key + "'");
    assertStringIncludes(line, m.public_safe ? ", true, 'approved'" : ", false, 'approved'");
  }
});

Deno.test("site_sections seed equals the website's fallback copy", () => {
  const defaults = JSON.parse(read("src/lib/site-section-defaults.json")) as Record<string, Record<string, unknown>>;
  for (const [page, sections] of Object.entries(defaults)) {
    for (const [key, content] of Object.entries(sections)) {
      const tag = "$" + page + "_" + key + "$";
      const start = MIGRATION.indexOf(tag);
      assert(start >= 0, "no seed for " + page + "/" + key);
      const end = MIGRATION.indexOf(tag, start + tag.length);
      const seeded = JSON.parse(MIGRATION.slice(start + tag.length, end));
      assertEquals(seeded, content, page + "/" + key + " seed differs from site-section-defaults.json");
    }
  }
});
