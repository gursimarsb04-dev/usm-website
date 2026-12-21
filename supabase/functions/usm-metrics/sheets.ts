// Pure parsing, validation and metric maths for the Google Sheets that stay USM's editing surface
// (USM Events, SSA NETWORK YoY). No I/O here: index.ts reads the sheets and writes the results.
//
// Privacy rule: an Issue names a tab, a real sheet row number and a column header, never a cell value.
// SSA NETWORK YoY holds students' phones, emails and addresses, so nothing from a cell may reach Slack.

import { calendarYearOf, schoolYearOf, termForDate } from "../_shared/terms.ts";
export { calendarYearOf, schoolYearOf, termForDate };

export interface ColumnAliases {
  [field: string]: string[];
}

export interface HeaderRowConfig {
  layout: "header_row";
  tab_rule: "current_year" | "latest_year";
  columns: ColumnAliases;
  required: string[];
  identity: string;
  numeric?: string[];
}

export interface PositionalConfig {
  layout: "positional";
  tab_rule: "current_year" | "latest_year";
  columns: Record<string, string>; // field -> column letter
  required_any: string[];
  dates?: string[];
}

export type SheetConfig = HeaderRowConfig | PositionalConfig;

export interface SheetSource {
  key: string;
  name: string;
  external_id: string;
  config: SheetConfig;
}

export interface TabValues {
  title: string;
  /** Real sheet row number of values[0] (1 when read from A1). */
  startRow: number;
  values: string[][];
}

export interface Issue {
  tab: string;
  row: number | null;
  column: string;
  problem: string;
}

export type Term = "spring" | "summer" | "fall" | "winter";

export interface EventRowParsed {
  tab: string;
  row: number;
  term: string | null; // e.g. "spring-2026"
  attendance: number | null;
}

export interface ChapterRowParsed {
  tab: string;
  row: number;
  school: string; // normalised key
}

// ── small helpers ─────────────────────────────────────────────────────────

export function norm(s: unknown): string {
  return String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * A number cell. Blank is null (not an error); "1,306" and "472" parse; anything else ("100 registered",
 * "TBD", "~50") is an error so a director can fix the cell rather than have it silently count as 0.
 */
export function parseNumber(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: true, value: null };
  if (/^-?\d+(\.\d+)?$/.test(s)) return { ok: true, value: Number(s) };
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return { ok: true, value: Number(s.replace(/,/g, "")) };
  return { ok: false };
}

const TERM_RE = /^(spring|summer|fall|autumn|winter)\s*'?(\d{4}|\d{2})$/i;

/** "Spring 2026", "Fall 25", "spring '26" -> "spring-2026". */
export function parseTerm(raw: unknown): string | null {
  const m = String(raw ?? "").trim().match(TERM_RE);
  if (!m) return null;
  const season = m[1].toLowerCase() === "autumn" ? "fall" : m[1].toLowerCase();
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return season + "-" + year;
}

/** Year range a tab title names: "2025-26" -> [2025, 2026], "2026-2027" -> [2026, 2027], "Fall 2025" -> [2025, 2025]. */
export function tabYears(title: string): [number, number] | null {
  const t = title.trim();
  const range = t.match(/(20\d{2})\s*[-–/]\s*(\d{2,4})\b/);
  if (range) {
    const a = Number(range[1]);
    const b = range[2].length === 2 ? Math.floor(a / 100) * 100 + Number(range[2]) : Number(range[2]);
    return [a, b];
  }
  const one = t.match(/\b(20\d{2})\b/);
  return one ? [Number(one[1]), Number(one[1])] : null;
}

/** "2026-2027" -> "2026-27"; "2022" -> "2022". */
export function schoolYearLabel(title: string): string {
  const y = tabYears(title);
  if (!y) return title.trim();
  if (y[0] === y[1]) return String(y[0]);
  return y[0] + "-" + String(y[1] % 100).padStart(2, "0");
}

/**
 * Which tabs to read.
 * current_year: tabs naming this calendar year or last (a school year spans both), e.g. in Dec 2026
 *   "Full Year 2026" and "Fall 2025". latest_year: the single tab with the newest starting year.
 * Tabs with no year in the title ("etc", "Template") are never read.
 */
export function pickTabs(titles: string[], rule: SheetConfig["tab_rule"], now: Date): string[] {
  const withYears = titles.map((t) => ({ t, y: tabYears(t) })).filter((x) => x.y !== null) as { t: string; y: [number, number] }[];
  if (rule === "latest_year") {
    const sorted = [...withYears].sort((a, b) => b.y[0] - a.y[0] || b.y[1] - a.y[1]);
    return sorted.map((x) => x.t);
  }
  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric" }).format(now));
  return withYears.filter((x) => x.y[1] === year || x.y[1] === year - 1 || x.y[0] === year).map((x) => x.t);
}

// ── header_row layout (USM Events) ────────────────────────────────────────

export interface HeaderMap {
  row: number; // real sheet row
  index: number; // index in values
  cols: Record<string, number>; // field -> column index
  labels: Record<string, string>; // field -> header text as written (headers are not personal data)
}

/** Find the header row (within the first 5 non-blank rows): the first row that names the identity column. */
export function mapHeaders(tab: TabValues, cfg: HeaderRowConfig): HeaderMap | null {
  const aliasOf = (cell: string): string | null => {
    const n = norm(cell);
    for (const [field, aliases] of Object.entries(cfg.columns)) if (aliases.some((a) => norm(a) === n)) return field;
    return null;
  };
  let seen = 0;
  for (let i = 0; i < tab.values.length && seen < 5; i++) {
    const row = tab.values[i] ?? [];
    if (row.every((c) => !String(c ?? "").trim())) continue;
    seen++;
    const cols: Record<string, number> = {};
    const labels: Record<string, string> = {};
    row.forEach((cell, c) => {
      const f = aliasOf(String(cell ?? ""));
      if (f && cols[f] === undefined) {
        cols[f] = c;
        labels[f] = String(cell).trim();
      }
    });
    if (cols[cfg.identity] !== undefined) return { row: tab.startRow + i, index: i, cols, labels };
  }
  return null;
}

export type RowKind = "blank" | "heading" | "total" | "data" | "other";

/**
 * blank: nothing in it. heading: a lone term label ("Spring 2026"). total: a TOTAL label, or no event name
 * but numbers (running sums such as "Spring 26 | 472" or "1778"). data: has an event name.
 */
export function classifyRow(row: string[], h: HeaderMap, identity: string): RowKind {
  const cells = row.map((c) => String(c ?? "").trim());
  const filled = cells.map((c, i) => [c, i] as const).filter(([c]) => c);
  if (!filled.length) return "blank";
  if (filled.length === 1 && parseTerm(filled[0][0])) return "heading";
  if (filled.some(([c]) => /^(grand\s+)?totals?\b/i.test(c))) return "total";
  const idCell = cells[h.cols[identity]] ?? "";
  if (!idCell) return filled.some(([c]) => parseNumber(c).ok) ? "total" : "other";
  return "data";
}

export interface EventsResult {
  rows: EventRowParsed[];
  issues: Issue[];
  tabsRead: string[];
}

export function parseEventsTab(tab: TabValues, cfg: HeaderRowConfig): { rows: EventRowParsed[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const rows: EventRowParsed[] = [];
  if (tab.values.every((r) => r.every((c) => !String(c ?? "").trim()))) return { rows, issues }; // empty tab
  const h = mapHeaders(tab, cfg);
  if (!h) {
    const name = cfg.columns[cfg.identity]?.[0] ?? cfg.identity;
    issues.push({ tab: tab.title, row: null, column: titleCase(name), problem: "header row not found" });
    return { rows, issues };
  }
  for (const f of cfg.required) {
    if (h.cols[f] === undefined) {
      issues.push({ tab: tab.title, row: h.row, column: titleCase(cfg.columns[f]?.[0] ?? f), problem: "required column missing" });
    }
  }
  let term = parseTerm(tab.title); // a tab named "Fall 2025" is one term
  for (let i = h.index + 1; i < tab.values.length; i++) {
    const row = tab.values[i] ?? [];
    const kind = classifyRow(row, h, cfg.identity);
    if (kind === "heading") {
      term = parseTerm(row.find((c) => String(c ?? "").trim()));
      continue;
    }
    if (kind !== "data") continue;
    const sheetRow = tab.startRow + i;
    for (const f of cfg.numeric ?? []) {
      const c = h.cols[f];
      if (c === undefined) continue;
      if (!parseNumber(row[c]).ok) issues.push({ tab: tab.title, row: sheetRow, column: h.labels[f], problem: "not a number" });
    }
    const att = h.cols["attendance"] !== undefined ? parseNumber(row[h.cols["attendance"]]) : { ok: true as const, value: null };
    rows.push({ tab: tab.title, row: sheetRow, term, attendance: att.ok ? att.value : null });
  }
  return { rows, issues };
}

// ── positional layout (SSA NETWORK YoY form responses) ────────────────────

const HEADERISH = /^(ssa name|name|university|school|college|campus|timestamp)$/i;
const DATEISH = /^(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/;

export function normalizeSchool(s: string): string {
  return norm(s).replace(/[.,'’]/g, "").replace(/^the /, "").replace(/\s+/g, " ").trim();
}

export function parseChaptersTab(tab: TabValues, cfg: PositionalConfig): { rows: ChapterRowParsed[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const rows: ChapterRowParsed[] = [];
  const col = (f: string) => (cfg.columns[f] ? columnIndex(cfg.columns[f]) : -1);
  tab.values.forEach((row, i) => {
    const get = (f: string) => (col(f) >= 0 ? String(row[col(f)] ?? "").trim() : "");
    const keyCells = cfg.required_any.map(get);
    if (keyCells.every((c) => !c)) return; // blank, or a row with neither school nor SSA name
    if (keyCells.filter((c) => c).every((c) => HEADERISH.test(c))) return; // a header-like row ("SSA Name", "University")
    const sheetRow = tab.startRow + i;
    for (const f of cfg.dates ?? []) {
      const v = get(f);
      if (v && !DATEISH.test(v) && Number.isNaN(Date.parse(v))) {
        issues.push({ tab: tab.title, row: sheetRow, column: "column " + cfg.columns[f] + " (" + f + ")", problem: "not a date" });
      }
    }
    const school = keyCells.find((c) => c) ?? "";
    rows.push({ tab: tab.title, row: sheetRow, school: normalizeSchool(school) });
  });
  return { rows, issues };
}

// ── metrics ───────────────────────────────────────────────────────────────

export interface MetricValue {
  metric_key: string;
  period: string;
  dims: Record<string, string>;
  value: number | null;
  source_ref: Record<string, unknown>;
}

function rowSpan(rows: { tab: string; row: number }[]): Record<string, string> {
  const by: Record<string, number[]> = {};
  for (const r of rows) (by[r.tab] ??= []).push(r.row);
  const out: Record<string, string> = {};
  for (const [t, ns] of Object.entries(by)) out[t] = "rows " + Math.min(...ns) + "–" + Math.max(...ns);
  return out;
}

/** students_reached per term, school year and calendar year; events_this_term per term. */
export function eventMetrics(rows: EventRowParsed[], sheetName: string): MetricValue[] {
  const out: MetricValue[] = [];
  const groups = new Map<string, EventRowParsed[]>();
  const add = (k: string, r: EventRowParsed) => {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  };
  for (const r of rows) {
    if (!r.term) continue;
    add("term:" + r.term, r);
    add("sy:" + schoolYearOf(r.term), r);
    add("cy:" + calendarYearOf(r.term), r);
  }
  for (const [k, rs] of groups) {
    const period = k.split(":")[1];
    const counted = rs.filter((r) => r.attendance !== null);
    const ref = {
      sheet: sheetName,
      ranges: rowSpan(rs),
      rows: rs.length,
      rows_without_attendance: rs.length - counted.length,
      grain: k.startsWith("term:") ? "term" : k.startsWith("sy:") ? "school_year" : "calendar_year",
    };
    out.push({
      metric_key: "students_reached",
      period,
      dims: {},
      value: counted.length ? counted.reduce((s, r) => s + (r.attendance ?? 0), 0) : null,
      source_ref: ref,
    });
    if (k.startsWith("term:")) out.push({ metric_key: "events_this_term", period, dims: {}, value: rs.length, source_ref: ref });
  }
  return out;
}

export function chapterMetric(rows: ChapterRowParsed[], tab: string, sheetName: string): MetricValue {
  const schools = new Set(rows.map((r) => r.school).filter(Boolean));
  return {
    metric_key: "active_chapters",
    period: schoolYearLabel(tab),
    dims: {},
    value: schools.size,
    source_ref: { sheet: sheetName, tab, ranges: rowSpan(rows), rows: rows.length, rule: "distinct schools (case and punctuation ignored)" },
  };
}

// ── validation run for one source ─────────────────────────────────────────

export interface SourceResult {
  source: string;
  name: string;
  tabsRead: string[];
  rowsSynced: number;
  issues: Issue[];
  metrics: MetricValue[];
}

/** Validate and compute one sheet source from the tabs pickTabs chose (latest first for latest_year). */
export function processSource(src: SheetSource, tabs: TabValues[]): SourceResult {
  const cfg = src.config;
  if (cfg.layout === "header_row") {
    const rows: EventRowParsed[] = [];
    const issues: Issue[] = [];
    for (const t of tabs) {
      const r = parseEventsTab(t, cfg);
      rows.push(...r.rows);
      issues.push(...r.issues);
    }
    return { source: src.key, name: src.name, tabsRead: tabs.map((t) => t.title), rowsSynced: rows.length, issues, metrics: eventMetrics(rows, src.name) };
  }
  // positional / latest_year: count the newest tab that has any responses; validate the newest tab.
  const issues: Issue[] = [];
  let chosen: { tab: string; rows: ChapterRowParsed[] } | null = null;
  for (const t of tabs) {
    const r = parseChaptersTab(t, cfg);
    if (t === tabs[0]) issues.push(...r.issues);
    if (r.rows.length) {
      if (t !== tabs[0]) issues.push(...r.issues);
      chosen = { tab: t.title, rows: r.rows };
      break;
    }
  }
  return {
    source: src.key,
    name: src.name,
    tabsRead: chosen ? [...new Set([tabs[0]?.title, chosen.tab].filter(Boolean) as string[])] : tabs.slice(0, 1).map((t) => t.title),
    rowsSynced: chosen?.rows.length ?? 0,
    issues,
    metrics: chosen ? [chapterMetric(chosen.rows, chosen.tab, src.name)] : [],
  };
}

// ── alert text ────────────────────────────────────────────────────────────

export const MAX_ALERT_LINES = 15;

export function issueLine(sourceName: string, i: Issue): string {
  return sourceName + " › " + i.tab + (i.row !== null ? " › row " + i.row : "") + " › " + i.column + ": " + i.problem;
}

/** One plain message per run covering every source with new issues. Never includes a cell value. */
export function buildAlert(results: SourceResult[]): string | null {
  const lines = results.flatMap((r) => r.issues.map((i) => issueLine(r.name, i)));
  if (!lines.length) return null;
  const shown = lines.slice(0, MAX_ALERT_LINES);
  const more = lines.length - shown.length;
  return [
    "Sheet check: " + lines.length + " problem" + (lines.length === 1 ? "" : "s") + " to fix before the numbers can be trusted.",
    ...shown.map((l) => "• " + l),
    more > 0 ? "+" + more + " more (see sync_runs)" : "",
    "Fix the cell in the sheet; the next daily check clears this.",
  ].filter(Boolean).join("\n");
}

/** Stable hash of a source's issues, so an unchanged problem is not re-posted every day. */
export async function issuesHash(issues: Issue[]): Promise<string | null> {
  if (!issues.length) return null;
  const lines = issues.map((i) => [i.tab, i.row ?? "", i.column, i.problem].join("|")).sort();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n")));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
