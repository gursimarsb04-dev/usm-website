// Pure helpers for second-brain-rhythms: New York time windows, run keys, countdown milestones,
// freshness math, PII scrubbing and Block Kit builders. No network, no Supabase: unit-tested in
// supabase/functions/tests/second-brain-rhythms_test.ts.
//
// Privacy rule for everything built here: counts and categories only. Free text that reaches Slack
// (event titles/locations, staged-update summaries, source titles) goes through scrub(), which removes
// every email address (organization ones included), phone numbers, SSNs, street addresses and donor amounts.
import { redactPII } from "../second-brain-slack/pii.ts";
import { schoolYearOf, termForDate } from "../_shared/terms.ts";

export const JOBS = [
  "leadership_pulse",
  "event_countdown",
  "freshness_sweeper",
  "grants_deadline_countdown",
  "grants_weekly_digest",
] as const;
export type Job = typeof JOBS[number];

export function isJob(v: unknown): v is Job {
  return typeof v === "string" && (JOBS as readonly string[]).includes(v);
}

// deno-lint-ignore no-explicit-any
export type Block = Record<string, any>;

export const TZ = "America/New_York";
export const MILESTONES = [30, 14, 7, 3, 1] as const;
export const STALE_DAYS = 180;
const DAY_MS = 86_400_000;

// ── New York wall clock ─────────────────────────────────────────────────────

export interface EtParts {
  /** YYYY-MM-DD in America/New_York */
  date: string;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  hour: number;
  minute: number;
}

const ET_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function etParts(d: Date): EtParts {
  const p: Record<string, string> = {};
  for (const part of ET_FMT.formatToParts(d)) p[part.type] = part.value;
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    weekday: WEEKDAYS[p.weekday] ?? -1,
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
  };
}

/** Whole days since 1970-01-01 for a YYYY-MM-DD calendar date. */
export function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function ymdFromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** New York calendar days from `now` to `target` (0 = same day, 1 = tomorrow, negative = past). */
export function etCalendarDaysUntil(target: Date, now: Date): number {
  return dayNumber(etParts(target).date) - dayNumber(etParts(now).date);
}

/** The most recent New York date (on or before `now`) that falls on `weekday`. */
export function etMostRecentWeekday(now: Date, weekday: number): string {
  const p = etParts(now);
  const back = (p.weekday - weekday + 7) % 7;
  return ymdFromDayNumber(dayNumber(p.date) - back);
}

/** The scheduled New York slot for each job. */
export const WINDOWS: Record<Job, { weekday: number | null; hour: number; label: string }> = {
  leadership_pulse: { weekday: 1, hour: 9, label: "Mondays 9:00 AM ET" },
  event_countdown: { weekday: null, hour: 9, label: "Daily 9:00 AM ET" },
  freshness_sweeper: { weekday: 3, hour: 10, label: "Wednesdays 10:00 AM ET" },
  grants_deadline_countdown: { weekday: null, hour: 9, label: "Daily 9:00 AM ET" },
  grants_weekly_digest: { weekday: 1, hour: 10, label: "Mondays 10:00 AM ET" },
};

/** True when `now` is inside the job's New York hour (cron fires at :00 for both possible UTC offsets). */
export function inWindow(job: Job, now: Date): boolean {
  const w = WINDOWS[job];
  const p = etParts(now);
  if (w.weekday !== null && p.weekday !== w.weekday) return false;
  return p.hour === w.hour;
}

// ── Run keys ────────────────────────────────────────────────────────────────

export function pulseRunKey(now: Date): string {
  return `leadership_pulse:${etMostRecentWeekday(now, 1)}`;
}

export function sweeperRunKey(now: Date): string {
  return `freshness_sweeper:${etMostRecentWeekday(now, 3)}`;
}

export function countdownRunKey(eventId: string, milestone: number): string {
  return `event_countdown:${eventId}:${milestone}d`;
}

// ── Countdown milestones ────────────────────────────────────────────────────

/**
 * The milestone a countdown is in for `daysLeft`: the smallest of 30/14/7/3/1 that is >= daysLeft.
 * A missed day still lands in the same milestone, so it fires late (with the real days left) instead of
 * never; the run_key dedup makes each milestone fire once. Returns null outside 1..30 days.
 */
export function milestoneFor(daysLeft: number): number | null {
  if (!Number.isFinite(daysLeft) || daysLeft < 1 || daysLeft > MILESTONES[0]) return null;
  let hit: number | null = null;
  for (const m of MILESTONES) if (m >= daysLeft) hit = m;
  return hit;
}

// ── Events ──────────────────────────────────────────────────────────────────

export interface EventRow {
  id: string;
  title: string | null;
  starts_at: string | null;
  location?: string | null;
  registration_url?: string | null;
  register_path?: string | null;
  display_date?: string | null;
  status?: string | null;
  is_current?: boolean | null;
  ssa_id?: string | null;
  show_in_catalog?: boolean | null;
  archived?: boolean | null;
}

/**
 * Events the rhythms talk about: current, not rejected, not archived, with a start date, and either
 * approved, a pending national event (no chapter), or a website catalog row (018).
 */
export function isTrackedEvent(e: EventRow): boolean {
  if (e.is_current !== true) return false;
  if (e.status === "rejected") return false;
  if (e.archived === true) return false;
  if (!e.starts_at || Number.isNaN(Date.parse(e.starts_at))) return false;
  return e.status === "approved" || (e.status === "pending" && !e.ssa_id) || e.show_in_catalog === true;
}

export function isPendingApproval(e: EventRow): boolean {
  return e.status === "pending";
}

/** Same title on the same New York day counts once (the 018 catalog row wins over an older seed row). */
export function dedupeEvents(events: EventRow[]): EventRow[] {
  const sorted = [...events].sort((a, b) =>
    Number(b.show_in_catalog === true) - Number(a.show_in_catalog === true) || String(a.id).localeCompare(String(b.id))
  );
  const seen = new Set<string>();
  const out: EventRow[] = [];
  for (const e of sorted) {
    const k = (e.title ?? "").trim().toLowerCase().replace(/\s+/g, " ") + "|" + etParts(new Date(e.starts_at!)).date;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out.sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!));
}

/** Tracked events starting 1..`withinDays` New York calendar days from now, soonest first. */
export function upcomingEvents(events: EventRow[], now: Date, withinDays: number): EventRow[] {
  return dedupeEvents(events.filter(isTrackedEvent)).filter((e) => {
    const d = etCalendarDaysUntil(new Date(e.starts_at!), now);
    return d >= 0 && d <= withinDays && Date.parse(e.starts_at!) > now.getTime();
  });
}

export interface CountdownDue {
  event: EventRow;
  daysLeft: number;
  milestone: number;
  runKey: string;
}

export function countdownsDue(events: EventRow[], now: Date): CountdownDue[] {
  const out: CountdownDue[] = [];
  for (const e of dedupeEvents(events.filter(isTrackedEvent))) {
    const daysLeft = etCalendarDaysUntil(new Date(e.starts_at!), now);
    const milestone = milestoneFor(daysLeft);
    if (milestone === null) continue;
    out.push({ event: e, daysLeft, milestone, runKey: countdownRunKey(e.id, milestone) });
  }
  return out;
}

// ── Freshness ───────────────────────────────────────────────────────────────

export interface SourceRow {
  id: string;
  title: string | null;
  notion_database?: string | null;
  notion_url?: string | null;
  source_url?: string | null;
  trust_level?: string | null;
  source_type?: string | null;
  currency?: string | null;
  captured_at?: string | null;
  updated_at?: string | null;
  last_synced_at?: string | null;
}

/** Age basis: captured_at, else updated_at, else last_synced_at. */
export function sourceAgeDate(s: SourceRow): Date | null {
  for (const v of [s.captured_at, s.updated_at, s.last_synced_at]) {
    if (v && !Number.isNaN(Date.parse(v))) return new Date(v);
  }
  return null;
}

export function ageInDays(from: Date, now: Date): number {
  return Math.floor((now.getTime() - from.getTime()) / DAY_MS);
}

/** Sources older than `days`, oldest first. Sources with no usable date are left out. */
export function staleSources(rows: SourceRow[], now: Date, days = STALE_DAYS): Array<SourceRow & { ageDays: number }> {
  const out: Array<SourceRow & { ageDays: number }> = [];
  for (const s of rows) {
    const d = sourceAgeDate(s);
    if (!d) continue;
    const ageDays = ageInDays(d, now);
    if (ageDays > days) out.push({ ...s, ageDays });
  }
  return out.sort((a, b) => b.ageDays - a.ageDays);
}

export function groupByDatabase<T extends { notion_database?: string | null }>(rows: T[]): Array<[string, T[]]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = (r.notion_database ?? "").trim() || "Uncategorized";
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

// ── Text safety ─────────────────────────────────────────────────────────────

const ANY_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const HAS_AT = /@/;

/** PII scrub + Slack mrkdwn escaping + length cap, for any free text that goes into a post. */
export function scrub(input: string | null | undefined, max = 140): string {
  let t = redactPII(String(input ?? "")).text.replace(ANY_EMAIL, "[email removed]");
  t = t.replace(/\s+/g, " ").trim();
  if (t.length > max) t = t.slice(0, max - 1).trimEnd() + "…";
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** <url|label> for http(s) URLs only; otherwise just the label. */
export function link(url: string | null | undefined, label: string): string {
  const u = String(url ?? "").trim();
  // No "@" at all: rules out mailto-style and user@host URLs that would put an address in the post.
  if (!/^https?:\/\/[^\s|<>]+$/i.test(u) || HAS_AT.test(u)) return label;
  return `<${u}|${label}>`;
}

// ── Number formatting (never invent numbers) ────────────────────────────────

/** A count, or null when the query failed. null renders as "unavailable", never 0. */
export type Count = number | null;

export function fmtCount(n: Count): string {
  return n === null || n === undefined || !Number.isFinite(n) ? "unavailable" : String(n);
}

export function fmtTrend(cur: Count, prev: Count): string {
  if (cur === null || !Number.isFinite(cur)) return "unavailable";
  if (prev === null || !Number.isFinite(prev)) return `${cur} (prior week unavailable)`;
  const diff = cur - prev;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
  return `${cur} (prior week ${prev}, ${sign}${Math.abs(diff)})`;
}

const DATE_FMT = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" });

export function eventDateLabel(e: EventRow): string {
  if (e.display_date && e.display_date.trim()) return scrub(e.display_date, 60);
  return DATE_FMT.format(new Date(e.starts_at!));
}

function absoluteUrl(url: string | null | undefined, siteUrl: string): string | null {
  const u = String(url ?? "").trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("/")) return siteUrl.replace(/\/$/, "") + u;
  return null;
}

// ── Block Kit builders ──────────────────────────────────────────────────────

const header = (text: string): Block => ({ type: "header", text: { type: "plain_text", text: text.slice(0, 150), emoji: true } });
const section = (text: string): Block => ({ type: "section", text: { type: "mrkdwn", text: text.slice(0, 2900) } });
const context = (text: string): Block => ({ type: "context", elements: [{ type: "mrkdwn", text: text.slice(0, 2900) }] });
const divider = (): Block => ({ type: "divider" });

export interface IntakeLine {
  label: string;
  current: Count;
  previous: Count;
}

export interface StagedSummary {
  page: string | null;
  section: string | null;
  summary: string | null;
}

// ── Metrics (metric_snapshots, migration 021) ───────────────────────────────

export interface MetricDefRow {
  key: string;
  label: string;
  unit: string;
  freshness_hours: number;
}

export interface SnapshotRow {
  metric_key: string;
  period: string;
  dims: Record<string, unknown> | null;
  value: number | string | null;
  computed_at: string;
}

export interface MetricLine {
  label: string;
  unit: string;
  period: string | null;
  value: number | null;
  computedAt: string | null;
  stale: boolean;
}

/** Pulse order. Anything else approved shows after these. */
export const PULSE_METRICS = [
  "students_reached",
  "events_this_term",
  "active_chapters",
  "grants_by_stage",
  "grant_dollars_awarded",
  "grant_deadlines_30d",
  "open_form_submissions",
  "approvals_waiting",
  "mailchimp_list_size",
] as const;

/**
 * One headline line per metric (dims = {} rows only). Term metrics show the current term, students reached
 * the current school year; everything else its newest period. A missing row is "unavailable", never 0.
 */
export function pickMetricLines(defs: MetricDefRow[], snaps: SnapshotRow[], now: Date): MetricLine[] {
  const term = termForDate(now);
  const preferred: Record<string, string> = { events_this_term: term, students_reached: schoolYearOf(term) };
  const order = (k: string) => {
    const i = (PULSE_METRICS as readonly string[]).indexOf(k);
    return i < 0 ? 99 : i;
  };
  return [...defs].sort((a, b) => order(a.key) - order(b.key) || a.key.localeCompare(b.key)).map((d) => {
    const rows = snaps.filter((s) => s.metric_key === d.key && (!s.dims || Object.keys(s.dims).length === 0));
    const want = preferred[d.key];
    const row = want
      ? rows.find((r) => r.period === want)
      : [...rows].sort((a, b) => b.period.localeCompare(a.period) || b.computed_at.localeCompare(a.computed_at))[0];
    const value = row && row.value !== null && Number.isFinite(Number(row.value)) ? Number(row.value) : null;
    const ageH = row ? (now.getTime() - new Date(row.computed_at).getTime()) / 3_600_000 : Infinity;
    return {
      label: d.label,
      unit: d.unit,
      period: row?.period ?? want ?? null,
      value,
      computedAt: row?.computed_at ?? null,
      stale: Boolean(row) && ageH > d.freshness_hours,
    };
  });
}

const AS_OF = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });

export function fmtMetric(m: MetricLine): string {
  const v = m.value === null ? "unavailable" : m.unit === "usd" ? "$" + Math.round(m.value).toLocaleString("en-US") : m.value.toLocaleString("en-US");
  const period = m.period && m.period !== "all" ? ` (${m.period})` : "";
  const stale = m.stale && m.computedAt ? ` _stale, as of ${AS_OF.format(new Date(m.computedAt))}_` : "";
  return `• *${m.label}${period}:* ${v}${stale}`;
}

export interface PulseData {
  weekOf: string;
  /** Headline numbers from metric_snapshots. null = query failed; omitted = section not shown. */
  metrics?: MetricLine[] | null;
  intake: IntakeLine[];
  staged: { pending: Count; editRequested: Count; queued: Count; published: Count; pendingItems: StagedSummary[] | null };
  brain: { generated7d: Count; saved7d: Count; openFlags: Count };
  events: EventRow[] | null;
  now: Date;
}

export function buildPulseBlocks(d: PulseData): { text: string; blocks: Block[] } {
  const blocks: Block[] = [header(`Monday Leadership Pulse · week of ${d.weekOf}`)];

  if (d.metrics !== undefined) {
    const body = d.metrics === null
      ? "_Unavailable_"
      : d.metrics.length
      ? d.metrics.map(fmtMetric).join("\n")
      : "_No approved metrics yet._";
    blocks.push(section(`*Key numbers*\n${body}`));
  }

  const intake = d.intake.map((l) => `• *${l.label}:* ${fmtTrend(l.current, l.previous)}`).join("\n");
  blocks.push(section(`*Intake, last 7 days*\n${intake || "_No intake tables configured._"}`));

  const s = d.staged;
  let staged = `*Staged website updates*\n• Pending approval: ${fmtCount(s.pending)}\n• Edit requested: ${fmtCount(s.editRequested)}\n` +
    `• Approved and queued: ${fmtCount(s.queued)}\n• Published: ${fmtCount(s.published)}`;
  if (s.pendingItems === null) staged += "\n_Pending items: unavailable_";
  else if (s.pendingItems.length) {
    staged += "\n" + s.pendingItems.slice(0, 5).map((p) => {
      const where = [p.page, p.section].filter(Boolean).map((x) => scrub(x, 40)).join(" › ");
      return `   ◦ ${where ? `_${where}_ — ` : ""}${scrub(p.summary, 120)}`;
    }).join("\n");
  }
  blocks.push(section(staged));

  blocks.push(section(
    `*Second Brain, last 7 days*\n• Cards generated: ${fmtCount(d.brain.generated7d)}\n• Outputs saved: ${fmtCount(d.brain.saved7d)}\n` +
      `• Open review flags: ${fmtCount(d.brain.openFlags)}`,
  ));

  let ev = "*Upcoming events, next 30 days*\n";
  if (d.events === null) ev += "_Unavailable_";
  else if (!d.events.length) ev += "_None on the calendar._";
  else {
    ev += d.events.slice(0, 10).map((e) => {
      const days = etCalendarDaysUntil(new Date(e.starts_at!), d.now);
      const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
      return `• *${scrub(e.title, 90)}* — ${eventDateLabel(e)} (${when})${isPendingApproval(e) ? " · _pending approval_" : ""}`;
    }).join("\n");
    if (d.events.length > 10) ev += `\n_+${d.events.length - 10} more_`;
  }
  blocks.push(section(ev));
  blocks.push(context("Counts only, no personal details. \"unavailable\" means a query failed, not zero. Posted by @USM Second Brain."));

  return { text: `Monday Leadership Pulse · week of ${d.weekOf}`, blocks };
}

export function buildCountdownBlocks(c: CountdownDue, siteUrl: string): { text: string; blocks: Block[] } {
  const e = c.event;
  const title = scrub(e.title, 120) || "Upcoming event";
  const left = c.daysLeft === 1 ? "1 day" : `${c.daysLeft} days`;
  const late = c.daysLeft !== c.milestone ? ` _(${c.milestone}-day checkpoint)_` : "";
  const lines = [`*${title}* is in *${left}*${late}`, `• *When:* ${eventDateLabel(e)}`];
  if (e.location) lines.push(`• *Where:* ${scrub(e.location, 120)}`);
  const reg = absoluteUrl(e.registration_url, siteUrl) ?? absoluteUrl(e.register_path, siteUrl);
  if (reg) lines.push(`• *Registration:* ${link(reg, "open")}`);
  if (isPendingApproval(e)) lines.push("• _Pending approval_");
  const blocks: Block[] = [
    header(`⏳ ${left} to go`),
    section(lines.join("\n")),
    context(`Event countdown · milestones at 30, 14, 7, 3 and 1 days · ${c.milestone}d`),
  ];
  return { text: `${title} is in ${left}`, blocks };
}

export interface SweeperData {
  weekOf: string;
  unknownTotal: Count;
  unknownItems: SourceRow[] | null;
  flagsTotal: Count;
  flags: Array<{ flag_type: string | null; source_titles: string[] | null; created_at: string | null }> | null;
  staleTotal: Count;
  staleItems: Array<SourceRow & { ageDays: number }> | null;
  now: Date;
}

function sourceLabel(s: SourceRow): string {
  // Braindump captures are titled from Slack messages and files, so their titles can carry personal details.
  if (s.trust_level === "braindump" || s.source_type === "braindump") return "Braindump capture";
  return scrub(s.title, 90) || "Untitled source";
}

function sourceLink(s: SourceRow): string {
  return link(s.notion_url || s.source_url, sourceLabel(s));
}

export function buildSweeperBlocks(d: SweeperData): { text: string; blocks: Block[] } {
  const blocks: Block[] = [header(`Freshness Sweeper · week of ${d.weekOf}`)];

  let unknown = `*Currency = Unknown:* ${fmtCount(d.unknownTotal)} sources`;
  if (d.unknownItems === null) unknown += "\n_List unavailable_";
  else if (d.unknownItems.length) {
    const shown = d.unknownItems.slice(0, 10);
    for (const [db, rows] of groupByDatabase(shown)) {
      unknown += `\n*${scrub(db, 60)}*\n` + rows.map((s) => `   ◦ ${sourceLink(s)}`).join("\n");
    }
    if (d.unknownTotal !== null && d.unknownTotal > shown.length) unknown += `\n_+${d.unknownTotal - shown.length} more_`;
  }
  blocks.push(section(unknown));
  blocks.push(divider());

  let flags = `*Open review flags:* ${fmtCount(d.flagsTotal)}`;
  if (d.flags === null) flags += "\n_List unavailable_";
  else if (d.flags.length) {
    flags += "\n" + d.flags.slice(0, 10).map((f) => {
      const titles = (f.source_titles ?? []).slice(0, 3).map((t) => scrub(t, 60)).filter(Boolean).join(", ") || "no source listed";
      const age = f.created_at ? ` · ${ageInDays(new Date(f.created_at), d.now)}d open` : "";
      return `   ◦ _${scrub(f.flag_type ?? "needs_review", 20).replace("_", " ")}_ — ${titles}${age}`;
    }).join("\n");
    if (d.flagsTotal !== null && d.flagsTotal > Math.min(10, d.flags.length)) flags += `\n_+${d.flagsTotal - Math.min(10, d.flags.length)} more_`;
  }
  blocks.push(section(flags));
  blocks.push(divider());

  let stale = `*Current sources older than ${STALE_DAYS} days:* ${fmtCount(d.staleTotal)}`;
  if (d.staleItems === null) stale += "\n_List unavailable_";
  else if (d.staleItems.length) {
    stale += "\n" + d.staleItems.slice(0, 10).map((s) => `   ◦ ${sourceLink(s)} · ${s.ageDays}d`).join("\n");
    if (d.staleTotal !== null && d.staleTotal > 10) stale += `\n_+${d.staleTotal - 10} more_`;
  }
  blocks.push(section(stale));
  blocks.push(context("Read-only sweep: nothing was changed. Age uses captured, else updated, else last synced. \"unavailable\" means a query failed."));

  return { text: `Freshness Sweeper · week of ${d.weekOf}`, blocks };
}
