// Pure grants logic shared by second-brain-grants-sync, second-brain-rhythms and second-brain-slack:
// Notion <-> Supabase stage/status maps, deadline extraction, the Notion row mapper and re-sync merge,
// countdown milestones and run keys, and the #grants button permission split.
// No network and no Supabase: unit-tested in supabase/functions/tests/grants_test.ts.
import { dayNumber, etMostRecentWeekday, etParts } from "../second-brain-rhythms/lib.ts";

// ── Stages ──────────────────────────────────────────────────────────────────

export const GRANT_STAGES = [
  "research",
  "selected",
  "waiting_approval",
  "draft_zero",
  "consulting_review",
  "submitted",
  "awarded",
  "declined",
  "reporting_due",
] as const;
export type GrantStage = typeof GRANT_STAGES[number];

export function isGrantStage(v: unknown): v is GrantStage {
  return typeof v === "string" && (GRANT_STAGES as readonly string[]).includes(v);
}

/** Same labels as src/lib/ops-constants.ts (GRANT_STAGES). */
export const STAGE_LABEL: Record<GrantStage, string> = {
  research: "Research",
  selected: "Selected",
  waiting_approval: "Waiting for approval",
  draft_zero: "Draft Zero",
  consulting_review: "Consulting review",
  submitted: "Submitted",
  awarded: "Awarded",
  declined: "Declined",
  reporting_due: "Reporting due",
};

/** Notion "Stage" select option -> Supabase stage. */
export const NOTION_STAGE_TO_STAGE: Record<string, GrantStage> = {
  "1. Research": "research",
  "2. Selected": "selected",
  "3. Waiting for approval": "waiting_approval",
  "4. Draft Zero": "draft_zero",
  "5. Consulting review": "consulting_review",
  "6. Submitted": "submitted",
  "7. Awarded": "awarded",
  "7. Declined": "declined",
  "8. Reporting due": "reporting_due",
};

export const STAGE_TO_NOTION_STAGE: Record<GrantStage, string> = Object.fromEntries(
  Object.entries(NOTION_STAGE_TO_STAGE).map(([k, v]) => [v, k]),
) as Record<GrantStage, string>;

/** Supabase stage -> the older Notion "Status" select, kept in step on Sync to Notion. */
export const STAGE_TO_NOTION_STATUS: Record<GrantStage, string> = {
  research: "prospect",
  selected: "prospect",
  waiting_approval: "prospect",
  draft_zero: "drafting",
  consulting_review: "drafting",
  submitted: "submitted",
  awarded: "awarded",
  declined: "declined",
  reporting_due: "reporting due",
};

/** Unknown or blank Notion stage -> research, flagged for a director. */
export function mapNotionStage(label: string | null | undefined): { stage: GrantStage; needsConfirm: boolean } {
  const key = String(label ?? "").trim();
  const hit = NOTION_STAGE_TO_STAGE[key];
  return hit ? { stage: hit, needsConfirm: false } : { stage: "research", needsConfirm: true };
}

// ── Deadlines ───────────────────────────────────────────────────────────────

// "LOI" and "portal" alone are not deadline words: they pull in clauses like "LOI signed by <name>"
// or "the doc contains a portal login".
const DEADLINE_WORDS =
  /\b(deadline|due|rolling|opens?|opening|closes?|closing|cycle|round|annually|apply by|applications? (?:open|close))\b/i;
/** Clauses that may carry a person, a credential or contact details are never kept. */
const PERSONAL_CUES =
  /\b(signed|contact\w*|advocate|follow(?:ed)? up|ask(?:ed)?|through|login|password|credentials?|email|phone|call(?:ed)?|met|meeting with)\b|@/i;
// Sentences end at . ! ? but not after a month abbreviation ("Due: Nov. 14, 2025").
const SENTENCE_SPLIT = /(?<!\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.)(?<=[.!?])\s+(?=[A-Z0-9'"\[])/;

/**
 * The deadline wording inside free-text Notes, verbatim, clause by clause. Only clauses that talk
 * about deadlines are kept, so the rest of the note (people, strategy, history) never travels.
 * A bare "(Name)" aside inside a kept clause is dropped too.
 */
export function extractDeadlinePhrase(notes: string | null | undefined, max = 240): string | null {
  const text = String(notes ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const kept: string[] = [];
  for (const sentence of text.split(SENTENCE_SPLIT)) {
    // Split on ";" and on ", " unless the comma sits inside a date ("Jan 5, 2027").
    for (const raw of sentence.split(/;\s*|,\s+(?!\d)/)) {
      const clause = raw.replace(/\s*\((?:[A-Z][a-z]+)\)/g, "").replace(/^[\s:–-]+|[\s.]+$/g, "").trim();
      if (clause && DEADLINE_WORDS.test(clause) && !PERSONAL_CUES.test(clause)) kept.push(clause);
    }
  }
  if (!kept.length) return null;
  const out = [...new Set(kept)].join("; ");
  return out.length > max ? out.slice(0, max - 1).trimEnd() + "…" : out;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const FULL_DATE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;
const HEDGES =
  /\b(early|mid|late|around|about|approx\w*|expected|likely|maybe|probably|estimate\w*|tbd|last year|previous|prior|opens?|round|annually|rolling|or|to|through|until|between|and)\b|[~?]|–|\d\s*-\s*\d/i;

/**
 * A deadline date only from wording that leaves no doubt: a clause that starts with "deadline" or
 * "due", has exactly one full month-day-year date, and no hedging (early, around, expected, ranges,
 * "last year", ...). Never infers a year. Returns YYYY-MM-DD or null.
 */
export function parseUnambiguousDeadline(phrase: string | null | undefined): string | null {
  for (const clause of String(phrase ?? "").split(/;\s*/)) {
    const c = clause.trim();
    if (!/^(deadline|due)\b/i.test(c)) continue;
    const dates = [...c.matchAll(FULL_DATE)];
    if (dates.length !== 1) continue;
    const rest = c.replace(dates[0][0], " ").replace(/^(deadline|due)\b:?/i, " ");
    if (HEDGES.test(rest) || /\d/.test(rest)) continue;
    const month = MONTHS[dates[0][1].toLowerCase().slice(0, dates[0][1].toLowerCase().startsWith("sept") ? 4 : 3)];
    const day = Number(dates[0][2]);
    const year = Number(dates[0][3]);
    if (!month || day < 1 || day > 31) continue;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) continue; // e.g. Feb 30
    return d.toISOString().slice(0, 10);
  }
  return null;
}

const PRE_SUBMISSION: GrantStage[] = ["selected", "waiting_approval", "draft_zero", "consulting_review"];

export interface DeadlineFields {
  deadline: string | null;
  deadline_raw: string | null;
  deadline_needs_review: boolean;
}

/**
 * Notion "Deadline" date wins (raw = that date). Otherwise the deadline phrase from Notes is kept
 * verbatim in deadline_raw. A date is taken from it only if it is unambiguous, and anything unclear
 * (rolling, no year, ranges) is flagged. An active pre-submission grant with no deadline at all is flagged too.
 */
export function resolveDeadline(notionDate: string | null | undefined, notes: string | null | undefined, stage: GrantStage): DeadlineFields {
  const iso = String(notionDate ?? "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { deadline: iso, deadline_raw: iso, deadline_needs_review: false };
  const raw = extractDeadlinePhrase(notes);
  const parsed = parseUnambiguousDeadline(raw);
  if (parsed) return { deadline: parsed, deadline_raw: raw, deadline_needs_review: false };
  return { deadline: null, deadline_raw: raw, deadline_needs_review: Boolean(raw) || PRE_SUBMISSION.includes(stage) };
}

// ── Notion row -> grants row ────────────────────────────────────────────────

export const PLACEHOLDER_TITLE = /^other submitted grants\b/i;

export function isPlaceholderTitle(title: string | null | undefined): boolean {
  return PLACEHOLDER_TITLE.test(String(title ?? "").trim());
}

/** Plain values pulled from one Notion page (Owner is never read). */
export interface NotionGrantInput {
  page_id: string;
  url: string | null;
  title: string;
  funder_titles: string[];
  funder_url: string | null;
  amount: number | null;
  amount_note: string | null;
  deadline_start: string | null;
  stage_label: string | null;
  status: string | null;
  currency: string | null;
  year: string | null;
  kind: string | null;
  program: string | null;
  notes: string | null;
  requirements: string | null;
  source_doc: string | null;
}

export interface MappedGrant extends DeadlineFields {
  notion_page_id: string;
  notion_url: string | null;
  title: string;
  funder: string;
  funder_url: string | null;
  amount: number | null;
  amount_note: string | null;
  stage: GrantStage;
  notion_status: string | null;
  notion_kind: string | null;
  currency: string | null;
  year: string | null;
  requirements: string | null;
  source_doc_url: string | null;
  is_placeholder: boolean;
  /** Only written when the row is first created. */
  notes: string | null;
}

export function dashless(id: string): string {
  return String(id ?? "").replace(/-/g, "").toLowerCase();
}

const blank = (v: string | null | undefined) => {
  const t = String(v ?? "").trim();
  return t ? t : null;
};

export function mapNotionGrant(n: NotionGrantInput): MappedGrant {
  const { stage, needsConfirm } = mapNotionStage(n.stage_label);
  const notesParts = [blank(n.notes), blank(n.program) ? "Program: " + blank(n.program) : null, needsConfirm ? "[Director to confirm] stage" : null]
    .filter(Boolean);
  const funders = n.funder_titles.map((t) => t.trim()).filter(Boolean);
  return {
    notion_page_id: dashless(n.page_id),
    notion_url: blank(n.url),
    title: blank(n.title) ?? "[Director to confirm] untitled grant",
    funder: funders.length ? funders.join(", ") : "Undisclosed",
    funder_url: blank(n.funder_url),
    amount: typeof n.amount === "number" && Number.isFinite(n.amount) ? n.amount : null,
    amount_note: blank(n.amount_note),
    stage,
    notion_status: blank(n.status),
    notion_kind: blank(n.kind),
    currency: blank(n.currency),
    year: blank(n.year),
    requirements: blank(n.requirements),
    source_doc_url: blank(n.source_doc),
    is_placeholder: isPlaceholderTitle(n.title),
    notes: notesParts.length ? notesParts.join("\n") : null,
    ...resolveDeadline(n.deadline_start, n.notes, stage),
  };
}

export interface ExistingGrant {
  id: string;
  notion_page_id: string | null;
  stage: GrantStage | string;
  stage_changed_at: string | null;
  notion_last_synced_at: string | null;
  deadline: string | null;
}

/** True when the portal or Slack moved the stage after the last Notion sync. */
export function stageMovedLocally(e: ExistingGrant): boolean {
  if (!e.stage_changed_at) return false;
  if (!e.notion_last_synced_at) return true;
  return Date.parse(e.stage_changed_at) > Date.parse(e.notion_last_synced_at);
}

/**
 * Update patch for a row that already exists. Descriptive fields always refresh. The stage is
 * kept when it was moved locally since the last sync. A deadline set in the portal survives when
 * Notion has no date. Notes are never overwritten. Rows are never deleted.
 */
export function mergeForUpdate(e: ExistingGrant, m: MappedGrant, syncedAt: string): { patch: Record<string, unknown>; stageKept: boolean } {
  const { notes: _notes, notion_page_id: _pid, stage, deadline, deadline_raw, deadline_needs_review, ...descriptive } = m;
  const patch: Record<string, unknown> = { ...descriptive, deadline_raw, notion_last_synced_at: syncedAt };
  if (deadline) {
    patch.deadline = deadline;
    patch.deadline_needs_review = deadline_needs_review;
  } else if (e.deadline) {
    patch.deadline_needs_review = false; // keep the portal's date
  } else {
    patch.deadline = null;
    patch.deadline_needs_review = deadline_needs_review;
  }
  const stageKept = stageMovedLocally(e) && e.stage !== stage;
  if (!stageMovedLocally(e) && e.stage !== stage) {
    patch.stage = stage;
    patch.stage_changed_at = syncedAt;
  }
  return { patch, stageKept };
}

// ── Countdown ───────────────────────────────────────────────────────────────

export const GRANT_MILESTONES = [14, 7, 3, 1] as const;

/** Smallest of 14/7/3/1 that is >= daysLeft, so a missed day still fires late (once). Null outside 1..14. */
export function grantMilestoneFor(daysLeft: number): number | null {
  if (!Number.isFinite(daysLeft) || daysLeft < 1 || daysLeft > GRANT_MILESTONES[0]) return null;
  let hit: number | null = null;
  for (const m of GRANT_MILESTONES) if (m >= daysLeft) hit = m;
  return hit;
}

/** Calendar days from today in New York to a YYYY-MM-DD date (a `date` column has no time zone). */
export function daysUntilDate(ymd: string, now: Date): number {
  return dayNumber(ymd) - dayNumber(etParts(now).date);
}

export function grantCountdownRunKey(grantId: string, milestone: number, date: string, kind: "deadline" | "report"): string {
  return `grants_deadline_countdown:${grantId}:${milestone}d:${date}` + (kind === "report" ? ":report" : "");
}

export function grantDigestRunKey(now: Date): string {
  return `grants_weekly_digest:${etMostRecentWeekday(now, 1)}`;
}

export interface GrantRow {
  id: string;
  title: string;
  funder: string | null;
  amount: number | string | null;
  amount_note?: string | null;
  currency?: string | null;
  deadline: string | null;
  deadline_raw?: string | null;
  deadline_needs_review?: boolean | null;
  decision_date?: string | null;
  report_due?: string | null;
  stage: string;
  notion_url?: string | null;
  notion_page_id?: string | null;
  notion_kind?: string | null;
  requirements?: string | null;
  pipeline_decision?: string | null;
  is_placeholder?: boolean | null;
  is_example?: boolean | null;
  draft_zero_checklist?: Array<{ item: string; done?: boolean }> | null;
  slack_channel?: string | null;
  slack_thread_ts?: string | null;
}

/** Rows that count anywhere: not placeholders or examples. */
export function isRealGrant(g: GrantRow): boolean {
  return g.is_placeholder !== true && g.is_example !== true;
}

/** Deadline countdowns skip placeholders, Outdated, skipped, and grants already past submission. */
export function deadlineCountdownEligible(g: GrantRow): boolean {
  if (!isRealGrant(g) || !g.deadline) return false;
  if (g.currency === "Outdated" || g.pipeline_decision === "skipped") return false;
  return !["submitted", "awarded", "declined", "reporting_due"].includes(g.stage);
}

/** Report countdowns: a report_due date on any live grant that was not declined or skipped. */
export function reportCountdownEligible(g: GrantRow): boolean {
  if (!isRealGrant(g) || !g.report_due) return false;
  if (g.currency === "Outdated" || g.pipeline_decision === "skipped") return false;
  return g.stage !== "declined";
}

export interface GrantCountdownDue {
  grant: GrantRow;
  kind: "deadline" | "report";
  date: string;
  daysLeft: number;
  milestone: number;
  runKey: string;
}

export function grantCountdownsDue(grants: GrantRow[], now: Date): GrantCountdownDue[] {
  const out: GrantCountdownDue[] = [];
  for (const g of grants) {
    const checks: Array<["deadline" | "report", string | null | undefined, boolean]> = [
      ["deadline", g.deadline, deadlineCountdownEligible(g)],
      ["report", g.report_due, reportCountdownEligible(g)],
    ];
    for (const [kind, date, ok] of checks) {
      if (!ok || !date) continue;
      const ymd = String(date).slice(0, 10);
      const daysLeft = daysUntilDate(ymd, now);
      const milestone = grantMilestoneFor(daysLeft);
      if (milestone === null) continue;
      out.push({ grant: g, kind, date: ymd, daysLeft, milestone, runKey: grantCountdownRunKey(g.id, milestone, ymd, kind) });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.grant.title.localeCompare(b.grant.title));
}

// ── #grants button permissions ──────────────────────────────────────────────

/** Read/draft buttons any member of private #grants may press there. */
export const GRANTS_READ_ACTIONS = new Set(["grant_draft_loi", "grant_pull_questions", "grant_open_portal", "shorten_250"]);

export const GRANT_ACTION_IDS = [
  "grant_draft_loi",
  "grant_pull_questions",
  "grant_open_portal",
  "grant_move_stage",
  "grant_sync_notion",
  "grant_add_pipeline",
  "grant_skip",
  "grant_checklist",
] as const;
export type GrantActionId = typeof GRANT_ACTION_IDS[number];

/**
 * "member": anyone who can see the message may press it (only members can see a private channel).
 * "director": mayAct() must pass. Outside #grants every button stays director-gated, as before.
 */
export function requiredPermission(actionId: string, channel: string | null | undefined, grantsChannel: string | null | undefined): "member" | "director" {
  if (grantsChannel && channel === grantsChannel && GRANTS_READ_ACTIONS.has(actionId)) return "member";
  if (actionId === "grant_open_portal") return "member"; // a link: opening it changes nothing
  return "director";
}

/** "<grant uuid>|<value>" packed into a Slack option or button value. */
export function packValue(grantId: string, v: string): string {
  return grantId + "|" + v;
}

export function unpackValue(v: string | null | undefined): { grantId: string; value: string } | null {
  const m = /^([0-9a-f-]{36})(?:\|(.*))?$/i.exec(String(v ?? ""));
  return m ? { grantId: m[1].toLowerCase(), value: m[2] ?? "" } : null;
}
