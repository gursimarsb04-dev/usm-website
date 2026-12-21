// Block Kit for #grants (cards, countdown, weekly digest) and the Slack App Home tab.
// Pure: unit-tested in supabase/functions/tests/grants_test.ts.
// Privacy: never shows Notes, Owner, emails or phones. Free text goes through scrub().
import { type Block, type Count, fmtCount, fmtTrend, link, scrub } from "../second-brain-rhythms/lib.ts";
import {
  daysUntilDate,
  GRANT_STAGES,
  type GrantCountdownDue,
  type GrantRow,
  isGrantStage,
  packValue,
  STAGE_LABEL,
} from "./grants.ts";

export const SLACK_MAX_BLOCKS = 50;
export const SLACK_HOME_MAX_BLOCKS = 100;
export const SLACK_SECTION_MAX = 2900;
export const PORTAL_ORIGIN = "https://unitedsikhmovement.org";
const TBC = "[Director to confirm]";

const clip = (s: string, n = SLACK_SECTION_MAX) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…");
const header = (text: string, blockId?: string): Block => {
  const b: Block = { type: "header", text: { type: "plain_text", text: clip(text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), 150), emoji: true } };
  if (blockId) b.block_id = blockId;
  return b;
};
const section = (text: string, blockId?: string): Block => {
  const b: Block = { type: "section", text: { type: "mrkdwn", text: clip(text) } };
  if (blockId) b.block_id = blockId;
  return b;
};
const context = (text: string, blockId?: string): Block => {
  const b: Block = { type: "context", elements: [{ type: "mrkdwn", text: clip(text) }] };
  if (blockId) b.block_id = blockId;
  return b;
};
const button = (actionId: string, text: string, value: string, style?: "primary" | "danger"): Block => {
  const b: Block = { type: "button", action_id: actionId, text: { type: "plain_text", text, emoji: true }, value };
  if (style) b.style = style;
  return b;
};

export function portalGrantUrl(id: string): string {
  return `${PORTAL_ORIGIN}/portal/grants/${id}`;
}

export function stageLabel(stage: string): string {
  return isGrantStage(stage) ? STAGE_LABEL[stage] : scrub(stage, 40);
}

const DATE_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
export function fmtDay(ymd: string | null | undefined): string {
  const s = String(ymd ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? DATE_FMT.format(new Date(s + "T00:00:00Z")) : TBC;
}

export function fmtAmount(g: Pick<GrantRow, "amount" | "amount_note">): string {
  const n = g.amount === null || g.amount === undefined || g.amount === "" ? NaN : Number(g.amount);
  const money = Number.isFinite(n) ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : TBC;
  return g.amount_note ? `${money} · _${scrub(g.amount_note, 120)}_` : money;
}

export function deadlineText(g: GrantRow): string {
  if (g.deadline) return fmtDay(g.deadline) + (g.deadline_needs_review ? " ⚠️ needs review" : "");
  if (g.deadline_raw) return `“${scrub(g.deadline_raw, 160)}” ⚠️ needs review`;
  return TBC;
}

/** Plain facts for the LOI prompt. No Notes and no Owner. */
export function grantFactsForPrompt(g: GrantRow): string {
  const lines = [
    "Grant: " + g.title,
    "Funder: " + (g.funder || TBC),
    "Stage: " + stageLabel(g.stage),
    "Deadline: " + (g.deadline ? g.deadline : g.deadline_raw ? `"${g.deadline_raw}" (unconfirmed)` : TBC),
    "Amount: " + (g.amount !== null && g.amount !== undefined && g.amount !== "" ? "$" + Number(g.amount).toLocaleString("en-US") : TBC) +
      (g.amount_note ? " (" + g.amount_note + ")" : ""),
    "Kind: " + (g.notion_kind || TBC),
  ];
  if (g.requirements) lines.push("Funder requirements: " + g.requirements);
  return lines.join("\n");
}

// ── Single grant card ───────────────────────────────────────────────────────

const CHECKLIST_STAGES = new Set(["selected", "waiting_approval", "draft_zero", "consulting_review"]);

export function stageSelect(g: GrantRow): Block {
  const options = GRANT_STAGES.map((s) => ({ text: { type: "plain_text", text: STAGE_LABEL[s] }, value: packValue(g.id, s) }));
  const el: Block = {
    type: "static_select",
    action_id: "grant_move_stage",
    placeholder: { type: "plain_text", text: "Move stage" },
    options,
  };
  const current = options.find((o) => o.value === packValue(g.id, g.stage));
  if (current) el.initial_option = current;
  return el;
}

export function checklistBlock(g: GrantRow): Block | null {
  const items = Array.isArray(g.draft_zero_checklist) ? g.draft_zero_checklist.filter((c) => c && c.item).slice(0, 10) : [];
  if (!items.length) return null;
  const options = items.map((c, i) => ({ text: { type: "mrkdwn", text: clip(scrub(c.item, 70), 75) }, value: packValue(g.id, String(i)) }));
  const el: Block = { type: "checkboxes", action_id: "grant_checklist", options };
  const initial = options.filter((_o, i) => items[i].done);
  if (initial.length) el.initial_options = initial;
  return { type: "actions", block_id: "grant_checklist:" + g.id, elements: [el] };
}

export interface GrantCardOpts {
  /** A line shown under the header, e.g. "⏳ Deadline in 7 days". */
  banner?: string;
  statusLines?: string[];
}

/** Full card for one grant, with every #grants button. block_id grant_card:<id> marks it as a single card. */
export function buildGrantCard(g: GrantRow, opts: GrantCardOpts = {}): Block[] {
  const blocks: Block[] = [header("📝 " + scrub(g.title, 140), "grant_card:" + g.id)];
  if (opts.banner) blocks.push(section(opts.banner, "grant_banner"));
  const fields = [
    `*Funder*\n${scrub(g.funder || "Undisclosed", 140)}`,
    `*Stage*\n${stageLabel(g.stage)}`,
    `*Deadline*\n${deadlineText(g)}`,
    `*Amount*\n${fmtAmount(g)}`,
    `*Currency*\n${g.currency ? scrub(g.currency, 20) : "Unknown"}`,
  ];
  if (g.report_due) fields.push(`*Report due*\n${fmtDay(g.report_due)}`);
  blocks.push({ type: "section", block_id: "grant_fields", fields: fields.map((t) => ({ type: "mrkdwn", text: clip(t, 1900) })) });

  const actions: Block[] = [
    button("grant_draft_loi", "✍️ Draft LOI", g.id, "primary"),
    button("grant_pull_questions", "📋 Pull Portal Questions", g.id),
    { ...button("grant_open_portal", "🔗 Open in Portal", g.id), url: portalGrantUrl(g.id) },
    stageSelect(g),
  ];
  if (g.notion_page_id) actions.push(button("grant_sync_notion", "🔄 Sync to Notion", g.id));
  if (g.stage === "research" && !g.pipeline_decision) {
    actions.push(button("grant_add_pipeline", "➕ Add to Pipeline", g.id), button("grant_skip", "⏭️ Skip", g.id));
  }
  blocks.push({ type: "actions", block_id: "grant_actions:" + g.id, elements: actions });
  if (CHECKLIST_STAGES.has(g.stage)) {
    const cl = checklistBlock(g);
    if (cl) blocks.push(cl);
  }
  if (opts.statusLines?.length) {
    blocks.push({ type: "context", block_id: "sb_status", elements: opts.statusLines.slice(-5).map((t) => ({ type: "mrkdwn", text: clip(t) })) });
  }
  const notion = g.notion_url ? link(g.notion_url, "Notion page") : "no Notion page linked";
  const flags = [g.is_placeholder ? "🧩 placeholder row, not a single grant" : null, g.pipeline_decision ? "pipeline: " + g.pipeline_decision : null]
    .filter(Boolean).join(" · ");
  blocks.push(context(
    `*Sources:* Supabase grants pipeline (synced from Notion Grants) · ${notion}\n*Trust:* missing facts are marked ${TBC}; nothing is submitted from Slack` +
      (flags ? " · " + flags : ""),
    "sb_footer",
  ));
  return blocks;
}

export function countdownBanner(c: GrantCountdownDue): string {
  const left = c.daysLeft === 1 ? "1 day" : `${c.daysLeft} days`;
  const what = c.kind === "report" ? "Report due" : "Deadline";
  const late = c.daysLeft !== c.milestone ? ` _(${c.milestone}-day checkpoint)_` : "";
  return `⏳ *${what} in ${left}* · ${fmtDay(c.date)}${late}`;
}

export function buildGrantCountdown(c: GrantCountdownDue): { text: string; blocks: Block[] } {
  const what = c.kind === "report" ? "Report due" : "Deadline";
  return {
    text: `${what} in ${c.daysLeft} day${c.daysLeft === 1 ? "" : "s"}: ${scrub(c.grant.title, 120)}`,
    blocks: buildGrantCard(c.grant, { banner: countdownBanner(c) }),
  };
}

/** Re-render a single card after an action, keeping its banner and status history. */
export function rerenderGrantCard(old: Block[], g: GrantRow, statusLine: string): Block[] {
  const banner = old.find((b) => b.block_id === "grant_banner")?.text?.text as string | undefined;
  const prior = (old.find((b) => b.block_id === "sb_status")?.elements ?? []).map((e: Block) => e.text).filter(Boolean);
  return buildGrantCard(g, { banner, statusLines: [...prior, statusLine] });
}

/** In a digest, swap one grant's buttons for a status line. */
export function patchGrantRow(old: Block[], grantId: string, statusLine: string): Block[] {
  return old.map((b) => (b.block_id === "grant_actions:" + grantId ? context(statusLine, "grant_done:" + grantId) : b));
}

export function isSingleGrantCard(blocks: Block[], grantId: string): boolean {
  return blocks.some((b) => b.block_id === "grant_card:" + grantId);
}

// ── Weekly digest ───────────────────────────────────────────────────────────

export interface DigestData {
  weekOf: string;
  now: Date;
  /** Non-placeholder grants. null means the query failed. */
  grants: GrantRow[] | null;
}

function grantLine(g: GrantRow, extra = ""): string {
  return `• *${scrub(g.title, 90)}* · ${scrub(g.funder || "Undisclosed", 60)}${extra}`;
}

/** Caps a message at Slack's limits: <= 50 blocks, every section <= 2,900 chars. */
export function capBlocks(blocks: Block[], max = SLACK_MAX_BLOCKS): Block[] {
  if (blocks.length <= max) return blocks;
  const keepTail = blocks[blocks.length - 1]?.block_id === "sb_footer" ? 1 : 0;
  const head = blocks.slice(0, max - 1 - keepTail);
  const dropped = blocks.length - head.length - keepTail;
  return [...head, context(`_+${dropped} more blocks not shown (Slack limit). Open the portal for the full list._`), ...blocks.slice(blocks.length - keepTail)];
}

export function buildGrantDigest(d: DigestData, maxResearch = 10): { text: string; blocks: Block[] } {
  const blocks: Block[] = [header(`Grants weekly digest · week of ${d.weekOf}`)];
  if (d.grants === null) {
    blocks.push(section("_Grants pipeline unavailable: the query failed. Nothing is counted as 0._"));
    return { text: `Grants weekly digest · week of ${d.weekOf}`, blocks };
  }
  const live = d.grants.filter((g) => g.is_placeholder !== true && g.is_example !== true);
  const active = live.filter((g) => g.currency !== "Outdated" && g.pipeline_decision !== "skipped");

  const byStage = GRANT_STAGES.map((s) => [s, live.filter((g) => g.stage === s).length] as const);
  blocks.push(section("*Pipeline by stage*\n" + byStage.map(([s, n]) => `• ${STAGE_LABEL[s]}: ${n}`).join("\n")));

  const due14 = active
    .filter((g) => g.deadline && !["submitted", "awarded", "declined", "reporting_due"].includes(g.stage))
    .map((g) => ({ g, d: daysUntilDate(String(g.deadline).slice(0, 10), d.now) }))
    .filter((x) => x.d >= 0 && x.d <= 14)
    .sort((a, b) => a.d - b.d);
  blocks.push(section("*Due in the next 14 days*\n" + (due14.length
    ? due14.slice(0, 15).map(({ g, d: n }) => grantLine(g, ` · ${fmtDay(g.deadline)} (${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`})`)).join("\n")
    : "_Nothing due._")));

  const unclear = active.filter((g) => g.deadline_needs_review && !["awarded", "declined"].includes(g.stage));
  blocks.push(section(`*Unclear deadlines (${unclear.length})*\n` + (unclear.length
    ? unclear.slice(0, 12).map((g) => grantLine(g, g.deadline_raw ? ` · “${scrub(g.deadline_raw, 100)}”` : ` · ${TBC}`)).join("\n") +
      (unclear.length > 12 ? `\n_+${unclear.length - 12} more_` : "")
    : "_None._")));

  const submitted = live.filter((g) => g.stage === "submitted" && (!g.decision_date || daysUntilDate(String(g.decision_date).slice(0, 10), d.now) >= 0));
  blocks.push(section(`*Submitted, awaiting a decision (${submitted.length})*\n` + (submitted.length
    ? submitted.slice(0, 12).map((g) => grantLine(g, g.decision_date ? ` · decision ${fmtDay(g.decision_date)}` : "")).join("\n") +
      (submitted.length > 12 ? `\n_+${submitted.length - 12} more_` : "")
    : "_None._")));

  const reports = live.filter((g) => g.stage === "reporting_due" || (g.report_due && daysUntilDate(String(g.report_due).slice(0, 10), d.now) >= 0));
  blocks.push(section(`*Reports due (${reports.length})*\n` + (reports.length
    ? reports.slice(0, 10).map((g) => grantLine(g, g.report_due ? ` · ${fmtDay(g.report_due)}` : "")).join("\n")
    : "_None._")));

  const research = live.filter((g) => g.stage === "research" && g.currency === "Current" && !g.pipeline_decision);
  blocks.push({ type: "divider" });
  blocks.push(section(`*Current research leads (${research.length})*` + (research.length ? "\nAdd to the pipeline or skip:" : "\n_None waiting._")));
  for (const g of research.slice(0, maxResearch)) {
    blocks.push(section(grantLine(g, ` · ${deadlineText(g)}`), "grant_row:" + g.id));
    blocks.push({
      type: "actions",
      block_id: "grant_actions:" + g.id,
      elements: [
        button("grant_add_pipeline", "➕ Add to Pipeline", g.id, "primary"),
        button("grant_skip", "⏭️ Skip", g.id),
        { ...button("grant_open_portal", "🔗 Open in Portal", g.id), url: portalGrantUrl(g.id) },
      ],
    });
  }
  if (research.length > maxResearch) blocks.push(context(`_+${research.length - maxResearch} more research leads in the portal._`));
  blocks.push(context(`*Sources:* Supabase grants pipeline (synced from Notion Grants) · *Trust:* counts exclude placeholder rows; missing facts are marked ${TBC}`, "sb_footer"));

  return { text: `Grants weekly digest · week of ${d.weekOf}`, blocks: capBlocks(blocks) };
}

// ── App Home ────────────────────────────────────────────────────────────────

export interface HomeData {
  grants: { due14: Count; unclear: Count; byStage: Array<[string, number]> | null };
  staged: Array<[string, Count]>;
  events: { count: Count; next: Array<{ title: string; date: string }> | null };
  intake: Array<{ label: string; current: Count; previous: Count }>;
  brain: { byCurrency: Array<[string, number]> | null; openFlags: Count; latestSync: string | null };
  runs: Array<{ job: string; status: string; at: string }> | null;
}

const homeLinks = (): Block => ({
  type: "actions",
  block_id: "home_links",
  elements: [
    { ...button("home_open_command", "Command center", "command"), url: `${PORTAL_ORIGIN}/portal/command` },
    { ...button("home_open_grants", "Grants", "grants"), url: `${PORTAL_ORIGIN}/portal/grants` },
    { ...button("home_open_review", "Review queue", "review"), url: `${PORTAL_ORIGIN}/portal/review` },
  ],
});

export function buildDirectorHome(d: HomeData, now: Date): Block[] {
  const at = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const blocks: Block[] = [
    header("USM Second Brain · Director home"),
    context(`Live counts as of ${at.format(now)} ET. Counts only, no personal details. "unavailable" means a query failed, not zero.`),
    homeLinks(),
    { type: "divider" },
  ];
  const stages = d.grants.byStage === null
    ? "unavailable"
    : d.grants.byStage.filter(([, n]) => n > 0).map(([s, n]) => `${stageLabel(s)} ${n}`).join(" · ") || "no grants yet";
  blocks.push(section(`*Grants*\n• Due in 14 days: ${fmtCount(d.grants.due14)}\n• Unclear deadlines: ${fmtCount(d.grants.unclear)}\n• By stage: ${stages}`));
  blocks.push(section("*Staged website updates*\n" + d.staged.map(([s, n]) => `• ${s.replace(/_/g, " ")}: ${fmtCount(n)}`).join("\n")));
  let ev = `*Upcoming events, next 30 days:* ${fmtCount(d.events.count)}`;
  if (d.events.next?.length) ev += "\n" + d.events.next.slice(0, 5).map((e) => `• ${scrub(e.title, 80)} · ${e.date}`).join("\n");
  blocks.push(section(ev));
  blocks.push(section("*Intake, last 7 days*\n" + d.intake.map((l) => `• ${l.label}: ${fmtTrend(l.current, l.previous)}`).join("\n")));
  const cur = d.brain.byCurrency === null ? "unavailable" : d.brain.byCurrency.map(([c, n]) => `${c} ${n}`).join(" · ") || "none";
  blocks.push(section(
    `*Second Brain health*\n• Sources by currency: ${cur}\n• Open review flags: ${fmtCount(d.brain.openFlags)}\n• Latest sync: ${d.brain.latestSync ? at.format(new Date(d.brain.latestSync)) + " ET" : "unavailable"}`,
  ));
  const runs = d.runs === null
    ? "unavailable"
    : d.runs.length
    ? d.runs.slice(0, 5).map((r) => `• ${r.job.replace(/_/g, " ")} · ${r.status} · ${at.format(new Date(r.at))} ET`).join("\n")
    : "_No runs yet._";
  blocks.push(section("*Last 5 rhythm runs*\n" + runs));
  return blocks.slice(0, SLACK_HOME_MAX_BLOCKS);
}

export function buildMemberHome(): Block[] {
  return [
    header("USM Second Brain"),
    section(
      "I answer from USM's Second Brain and draft grant, ad, website and event work. Mention me in a channel, or DM me.\n" +
        "• `@USM Second Brain help` shows the four director workflows.\n" +
        "• In #grants, anyone in the channel can use *Draft LOI*, *Pull Portal Questions*, *Shorten to 250* and *Open in Portal*. Stage moves, syncs and saves are for directors.",
    ),
    context("Live counts on this tab are shown to USM directors only."),
  ];
}
