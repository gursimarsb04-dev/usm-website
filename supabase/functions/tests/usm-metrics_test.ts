// usm-metrics: sheet parsing, validation, metrics and alert text. Fixtures follow the real tabs' shapes
// (header aliases, term headings, TOTAL and running-sum rows, blank cells) with made-up rows.
import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import {
  buildAlert,
  classifyRow,
  type HeaderRowConfig,
  issuesHash,
  mapHeaders,
  MAX_ALERT_LINES,
  parseNumber,
  parseTerm,
  pickTabs,
  type PositionalConfig,
  processSource,
  schoolYearLabel,
  schoolYearOf,
  type SheetSource,
  type TabValues,
  termForDate,
} from "../usm-metrics/sheets.ts";

const EVENTS_CFG: HeaderRowConfig = {
  layout: "header_row",
  tab_rule: "current_year",
  columns: {
    date: ["event dates", "event date", "dates", "date"],
    event: ["event name", "event"],
    attendance: ["attendance"],
    ssas: ["# of ssas", "# ssas", "ssas"],
    speakers: ["speakers"],
  },
  required: ["date", "event", "attendance"],
  identity: "event",
  numeric: ["attendance", "ssas", "speakers"],
};

const SSA_CFG: PositionalConfig = {
  layout: "positional",
  tab_rule: "latest_year",
  columns: { timestamp: "A", ssa_name: "B", school: "C" },
  required_any: ["school", "ssa_name"],
  dates: ["timestamp"],
};

const EVENTS: SheetSource = { key: "usm_events", name: "USM Events", external_id: "x", config: EVENTS_CFG };
const SSA: SheetSource = { key: "ssa_network_yoy", name: "SSA NETWORK YoY", external_id: "y", config: SSA_CFG };

// "Full Year 2026": header row 1, term heading rows with only column A, a numbers-only running total.
const spring = [91, 30, 6, "", 31, 11, 110, 20, 46, 20, 100, 7];
const FULL_YEAR_2026: TabValues = {
  title: "Full Year 2026",
  startRow: 1,
  values: [
    ["Event Dates", "Location", "Event Name", "Category", "Attendance", "# of SSAs", "Speakers", "Est. Budget", "Notes"],
    ["Spring 2026"],
    ...spring.map((a, i) => ["Jan " + (i + 1), "Campus", "Spring event " + (i + 1), "Social", String(a), "2", "1", i === 0 ? "usm - 568" : "25,000", ""]),
    ["", "", "", "", "472", "20"],
    ["Fall 2026"],
    ["Sep 12", "Campus", "Fall kickoff", "Social", "40", "3", "", "Lobbying", ""],
    ["Oct 3", "Campus", "Kirtan night", "Sikhi", "", "", "", "", ""],
  ],
};

// "Fall 2025": different header names, a data row whose date cell says "Fall 2025", a blank-date row,
// TOTAL / running-sum rows (one labelled in the Budget column) and a numbers-only row.
const FALL_2025: TabValues = {
  title: "Fall 2025",
  startRow: 1,
  values: [
    ["Date", "Location", "Event", "Financials", "", "Budget", "Attendance", "ssas", "speakers"],
    ["Fall 2025", "Online", "Welcome call", "", "", "", "300", "10", "2"],
    ["", "Campus", "Sikh Awareness Week", "", "", "", "535", "12", "4"],
    ["Oct 4", "Campus", "Retreat", "", "", "", "250", "8", "3"],
    ["Nov 1", "Campus", "Langar", "", "", "", "121", "5", "1"],
    ["Dec 6", "Campus", "Gala", "", "", "", "1,00", "4", "2"],
    ["TOTAL", "", "", "", "", "", "1306"],
    ["", "", "", "", "", "Spring 26", "472"],
    ["", "", "", "", "", "", "1778"],
    ["", "", "", "", "", "", "32", "60"],
  ],
};

Deno.test("parseNumber: blanks, commas, and text that must be fixed", () => {
  assertEquals(parseNumber(""), { ok: true, value: null });
  assertEquals(parseNumber(" 472 "), { ok: true, value: 472 });
  assertEquals(parseNumber("1,306"), { ok: true, value: 1306 });
  assertEquals(parseNumber("25,000"), { ok: true, value: 25000 });
  assertEquals(parseNumber("100 registered").ok, false);
  assertEquals(parseNumber("1,00").ok, false);
  assertEquals(parseNumber("TBD").ok, false);
});

Deno.test("terms, school years and tab years", () => {
  assertEquals(parseTerm("Spring 2026"), "spring-2026");
  assertEquals(parseTerm("Fall 25"), "fall-2025");
  assertEquals(parseTerm("Spring event"), null);
  assertEquals(schoolYearOf("fall-2025"), "2025-26");
  assertEquals(schoolYearOf("spring-2026"), "2025-26");
  assertEquals(schoolYearLabel("2026-2027"), "2026-27");
  assertEquals(schoolYearLabel("2025-26"), "2025-26");
  assertEquals(termForDate(new Date("2026-12-21T12:00:00Z")), "fall-2026");
  assertEquals(termForDate(new Date("2026-02-01T12:00:00Z")), "spring-2026");
});

Deno.test("pickTabs: current_year reads this year and last; latest_year newest first; no-year tabs skipped", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  assertEquals(pickTabs(["Full Year 2026", "Fall 2025", "Spring 2024", "Template"], "current_year", now), ["Full Year 2026", "Fall 2025"]);
  assertEquals(pickTabs(["2022", "2023-24", "2024-25", "2025-26", "2026-2027", "etc"], "latest_year", now).slice(0, 2), ["2026-2027", "2025-26"]);
});

Deno.test("mapHeaders matches aliases case-insensitively and records the real header row", () => {
  const h = mapHeaders(FALL_2025, EVENTS_CFG)!;
  assertEquals(h.row, 1);
  assertEquals(h.cols, { date: 0, event: 2, attendance: 6, ssas: 7, speakers: 8 });
  assertEquals(h.labels.ssas, "ssas");
  const h2 = mapHeaders(FULL_YEAR_2026, EVENTS_CFG)!;
  assertEquals(h2.labels.ssas, "# of SSAs");
});

Deno.test("classifyRow: headings, totals, running sums, blank and data rows", () => {
  const h = mapHeaders(FALL_2025, EVENTS_CFG)!;
  assertEquals(classifyRow(["Spring 2026"], h, "event"), "heading");
  assertEquals(classifyRow(FALL_2025.values[1], h, "event"), "data"); // "Fall 2025" in the date cell, but has an event
  assertEquals(classifyRow(FALL_2025.values[6], h, "event"), "total");
  assertEquals(classifyRow(FALL_2025.values[7], h, "event"), "total");
  assertEquals(classifyRow(FALL_2025.values[9], h, "event"), "total");
  assertEquals(classifyRow(["", " ", ""], h, "event"), "blank");
});

Deno.test("students reached: 1306 (fall 2025) + 472 (spring 2026) = 1778 for 2025-26, with real row numbers", () => {
  const fixed: TabValues = { ...FALL_2025, values: FALL_2025.values.map((r) => r.map((c) => (c === "1,00" ? "100" : c))) };
  const r = processSource(EVENTS, [FULL_YEAR_2026, fixed]);
  assertEquals(r.issues, []);
  const get = (k: string, p: string) => r.metrics.find((m) => m.metric_key === k && m.period === p)?.value;
  assertEquals(get("students_reached", "fall-2025"), 1306);
  assertEquals(get("students_reached", "spring-2026"), 472);
  assertEquals(get("students_reached", "2025-26"), 1778);
  assertEquals(get("students_reached", "2026"), 512);
  assertEquals(get("events_this_term", "spring-2026"), 12);
  assertEquals(get("events_this_term", "fall-2026"), 2);
  const ref = r.metrics.find((m) => m.metric_key === "students_reached" && m.period === "spring-2026")!.source_ref;
  assertEquals(ref.ranges, { "Full Year 2026": "rows 3–14" });
  assertEquals(ref.rows_without_attendance, 1);
});

Deno.test("validator flags a non-numeric cell by tab, row and header, never by value", () => {
  const r = processSource(EVENTS, [FULL_YEAR_2026, FALL_2025]);
  assertEquals(r.issues, [{ tab: "Fall 2025", row: 6, column: "Attendance", problem: "not a number" }]);
  const msg = buildAlert([r])!;
  assert(msg.includes("USM Events › Fall 2025 › row 6 › Attendance: not a number"));
  assert(!msg.includes("1,00"));
});

Deno.test("validator flags a missing required column at the header row", () => {
  const broken: TabValues = { ...FALL_2025, values: [["Date", "Location", "Event", "Headcount"], ["Oct 4", "Campus", "Retreat", "40"]] };
  const r = processSource(EVENTS, [broken]);
  assertEquals(r.issues, [{ tab: "Fall 2025", row: 1, column: "Attendance", problem: "required column missing" }]);
});

Deno.test("an empty tab is skipped without an issue", () => {
  const r = processSource(EVENTS, [{ title: "Spring 2025", startRow: 1, values: [] }]);
  assertEquals(r.issues, []);
  assertEquals(r.rowsSynced, 0);
});

// SSA NETWORK YoY: no header row; PII in later columns.
const PII = ["555-867-5309", "student@example.com", "12 Elm St"];
const SSA_2026: TabValues = {
  title: "2026-2027",
  startRow: 1,
  values: [
    [""],
    ["9/12/2026 14:33:00", "Sikh Student Association", "UC Berkeley", ...PII],
    ["9/13/2026 10:01:00", "SSA", "uc berkeley.", ...PII],
    ["9/14/2026 09:00:00", "Sikh Club", "Rutgers University", ...PII],
    ["yesterday-ish", "SSA", "NYU", ...PII],
  ],
};
const SSA_2025: TabValues = {
  title: "2025-26",
  startRow: 1,
  values: [["", "SSA Name", "University"], ["1/2/2025", "A", "School A"]],
};

Deno.test("active chapters: distinct schools in the latest tab, header-like rows skipped", () => {
  const r = processSource(SSA, [SSA_2026, SSA_2025]);
  assertEquals(r.metrics.length, 1);
  assertEquals(r.metrics[0].period, "2026-27");
  assertEquals(r.metrics[0].value, 3);
  assertEquals(r.issues, [{ tab: "2026-2027", row: 5, column: "column A (timestamp)", problem: "not a date" }]);
  const msg = buildAlert([r])!;
  for (const p of [...PII, "yesterday-ish", "NYU", "Berkeley"]) assert(!msg.includes(p), "alert leaked " + p);
});

Deno.test("active chapters fall back to the newest tab that has responses", () => {
  const r = processSource(SSA, [{ title: "2026-2027", startRow: 1, values: [] }, SSA_2025]);
  assertEquals(r.metrics[0].period, "2025-26");
  assertEquals(r.metrics[0].value, 1);
});

Deno.test("alert: one message, capped at 15 lines plus '+N more'", () => {
  const issues = Array.from({ length: 20 }, (_, i) => ({ tab: "Full Year 2026", row: i + 2, column: "Attendance", problem: "not a number" }));
  const msg = buildAlert([{ source: "usm_events", name: "USM Events", tabsRead: [], rowsSynced: 0, issues, metrics: [] }])!;
  assertEquals(msg.split("\n").filter((l) => l.startsWith("• ")).length, MAX_ALERT_LINES);
  assert(msg.includes("+5 more"));
  assertEquals(buildAlert([{ source: "s", name: "S", tabsRead: [], rowsSynced: 0, issues: [], metrics: [] }]), null);
});

Deno.test("issuesHash is order-independent and changes when the problem changes", async () => {
  const a = { tab: "T", row: 2, column: "Attendance", problem: "not a number" };
  const b = { tab: "T", row: 9, column: "SSAs", problem: "not a number" };
  assertEquals(await issuesHash([a, b]), await issuesHash([b, a]));
  assertNotEquals(await issuesHash([a]), await issuesHash([a, b]));
  assertEquals(await issuesHash([]), null);
});
