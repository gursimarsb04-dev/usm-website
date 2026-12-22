import { assertEquals } from "jsr:@std/assert@1";
import { buildAlertPost, compare, evaluate, type AlertRule, type Snapshot } from "../usm-metrics/alerts.ts";

const rule = (over: Partial<AlertRule> = {}): AlertRule => ({
  id: "r1", name: "No owner", metric_key: "gap_grants_no_owner", dims: {}, op: "gt", threshold: 0,
  message: "{value} open grant(s) have no owner.", href: "/portal/grants", last_firing: false, ...over,
});
const snap = (value: number | null, over: Partial<Snapshot> = {}): Snapshot => ({
  metric_key: "gap_grants_no_owner", period: "all", dims: {}, value, computed_at: "2026-12-22T10:07:00Z", ...over,
});

Deno.test("compare covers every operator", () => {
  assertEquals([compare("gt", 2, 1), compare("gte", 1, 1), compare("lt", 0, 1), compare("lte", 1, 1), compare("eq", 1, 1), compare("ne", 1, 1)],
    [true, true, true, true, true, false]);
});

Deno.test("fires once on the transition, not while it stays over", () => {
  const rows = [snap(3), snap(1, { dims: { grant_id: "x" } })];
  const [first] = evaluate([rule()], rows);
  assertEquals([first.value, first.firing, first.notify], [3, true, true]);
  const [again] = evaluate([rule({ last_firing: true })], rows);
  assertEquals([again.firing, again.notify], [true, false]);
});

Deno.test("missing or errored numbers never fire", () => {
  assertEquals(evaluate([rule()], [snap(null)])[0].firing, false);
  assertEquals(evaluate([rule()], [])[0].firing, false);
});

Deno.test("dims must match exactly and the newest row wins", () => {
  const r = rule({ dims: { stage: "research" }, metric_key: "grants_by_stage" });
  const rows = [
    snap(1, { metric_key: "grants_by_stage", dims: { stage: "research" }, computed_at: "2026-12-21T10:00:00Z" }),
    snap(5, { metric_key: "grants_by_stage", dims: { stage: "research" }, computed_at: "2026-12-22T10:00:00Z" }),
    snap(9, { metric_key: "grants_by_stage", dims: {} }),
  ];
  assertEquals(evaluate([r], rows)[0].value, 5);
});

Deno.test("post lists only newly firing rules, with a link", () => {
  const evals = evaluate([rule(), rule({ id: "r2", last_firing: true })], [snap(2)]);
  assertEquals(buildAlertPost(evals, { gap_grants_no_owner: "Open grants with no owner" }, "https://example.org/"),
    "*Alerts*\n• 2 open grant(s) have no owner. <https://example.org/portal/grants|Open>");
  assertEquals(buildAlertPost(evaluate([rule()], [snap(0)]), {}, null), null);
});
