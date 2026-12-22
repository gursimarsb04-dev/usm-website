// second-brain-rhythms: scheduled Slack posts for the USM Second Brain.
// Jobs leadership_pulse, event_countdown and freshness_sweeper post to SLACK_RHYTHMS_CHANNEL_ID
// (fallback SLACK_BRAINDUMP_CHANNEL_ID). grants_deadline_countdown and grants_weekly_digest (020)
// post only to SLACK_GRANTS_CHANNEL_ID.
//
// Called by pg_cron through public.invoke_slack_rhythm() (migration 019) with header x-cron-secret.
// Deploy with --no-verify-jwt: the cron secret is the only auth.
//
//   ?job=leadership_pulse|event_countdown|freshness_sweeper   run one job (omit: every job whose window is now)
//   ?dry_run=true   build the Block Kit JSON and return it; post nothing; log status 'dry_run'
//   ?force=true     ignore the New York time window (secret still required; run_key dedup still applies)
//
// Read-only on every table except public.slack_rhythm_runs. Posts counts and categories only.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.8";
import {
  type Block,
  buildCountdownBlocks,
  buildPulseBlocks,
  buildSweeperBlocks,
  type Count,
  countdownsDue,
  type EventRow,
  etMostRecentWeekday,
  etParts,
  type IntakeLine,
  type MetricDefRow,
  type MetricLine,
  pickMetricLines,
  inWindow,
  isJob,
  type Job,
  JOBS,
  pulseRunKey,
  type SnapshotRow,
  type SourceRow,
  staleSources,
  type StagedSummary,
  sweeperRunKey,
  upcomingEvents,
} from "./lib.ts";
import { buildGrantCountdown, buildGrantDigest } from "../_shared/grant-cards.ts";
import { grantCountdownsDue, grantDigestRunKey, type GrantRow } from "../_shared/grants.ts";

// The rhythms post to USM's Slack, so they read USM's metrics only.
const USM_ORG = "00000000-0000-4000-8000-000000000001";
import { agentRoutine, routineEnabled } from "../_shared/agent-routines.ts";

// ── env + plumbing (self-contained; the brain.ts copies stay untouched) ─────

function env(name: string): string {
  return (Deno.env.get(name) ?? "").trim();
}

function parseJsonEnv(name: string): Record<string, string> {
  try {
    const v = JSON.parse(env(name) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function adminKey(): string {
  const secrets = parseJsonEnv("SUPABASE_SECRET_KEYS");
  return secrets["default"] ?? Object.values(secrets)[0] ?? env("SUPABASE_SERVICE_ROLE_KEY");
}

function db(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json" } });
}

function channelId(): string | null {
  return env("SLACK_RHYTHMS_CHANNEL_ID") || env("SLACK_BRAINDUMP_CHANNEL_ID") || null;
}

function grantsChannelId(): string | null {
  return env("SLACK_GRANTS_CHANNEL_ID") || null;
}

function siteUrl(): string {
  return env("SITE_URL") || "https://unitedsikhmovement.org";
}

// deno-lint-ignore no-explicit-any
type SlackResp = { ok: boolean; error?: string; ts?: string; [k: string]: any };

async function postMessage(channel: string, text: string, blocks: Block[]): Promise<SlackResp> {
  const token = env("SLACK_BOT_TOKEN");
  if (!token) return { ok: false, error: "no_token" };
  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel, text, blocks, unfurl_links: false, unfurl_media: false }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "bad_json" }));
    if (!data.ok) console.warn("chat.postMessage failed:", data.error);
    return data;
  } catch (e) {
    console.error("chat.postMessage network error:", (e as Error).message);
    return { ok: false, error: "network_error" };
  }
}

// ── run log (slack_rhythm_runs) ─────────────────────────────────────────────

type RunStatus = "started" | "sent" | "skipped" | "dry_run" | "error";

async function alreadySent(sb: SupabaseClient, runKey: string): Promise<boolean | null> {
  const { data, error } = await sb.from("slack_rhythm_runs").select("id").eq("run_key", runKey).eq("status", "sent").limit(1);
  if (error) {
    console.error("slack_rhythm_runs lookup failed:", error.message);
    return null; // unknown: the caller must not post
  }
  return (data ?? []).length > 0;
}

async function logRun(
  sb: SupabaseClient,
  row: { job: Job; run_key: string; status: RunStatus; dry_run?: boolean; slack_channel?: string | null; detail?: unknown; error?: string | null },
): Promise<string | null> {
  const { data, error } = await sb.from("slack_rhythm_runs").insert({
    job: row.job,
    run_key: row.run_key,
    status: row.status,
    dry_run: row.dry_run ?? false,
    slack_channel: row.slack_channel ?? null,
    detail: row.detail ?? {},
    error: row.error ?? null,
    finished_at: row.status === "started" ? null : new Date().toISOString(),
  }).select("id").single();
  if (error) {
    console.error("slack_rhythm_runs insert failed:", error.message);
    return null;
  }
  return data?.id ?? null;
}

async function finishRun(sb: SupabaseClient, id: string, patch: { status: RunStatus; slack_message_ts?: string | null; error?: string | null; detail?: unknown }) {
  const { error } = await sb.from("slack_rhythm_runs").update({ ...patch, finished_at: new Date().toISOString() }).eq("id", id);
  if (error) console.error("slack_rhythm_runs update failed:", error.message, error.code === "23505" ? "(already sent)" : "");
}

interface Outcome {
  job: Job;
  run_key: string;
  status: RunStatus;
  reason?: string;
  error?: string;
  slack_message_ts?: string;
  text?: string;
  blocks?: Block[];
}

/** Dedup check -> dry run or post -> log. One call per run key. */
async function deliver(
  sb: SupabaseClient,
  job: Job,
  runKey: string,
  msg: { text: string; blocks: Block[] },
  opts: { dryRun: boolean; detail: Record<string, unknown>; grantsOnly?: boolean },
): Promise<Outcome> {
  if (opts.dryRun) {
    await logRun(sb, { job, run_key: runKey, status: "dry_run", dry_run: true, detail: opts.detail });
    return { job, run_key: runKey, status: "dry_run", text: msg.text, blocks: msg.blocks };
  }
  const sent = await alreadySent(sb, runKey);
  if (sent === null) {
    await logRun(sb, { job, run_key: runKey, status: "error", error: "dedup lookup failed", detail: opts.detail });
    return { job, run_key: runKey, status: "error", error: "dedup lookup failed; not posting" };
  }
  if (sent) {
    await logRun(sb, { job, run_key: runKey, status: "skipped", detail: { ...opts.detail, reason: "already_sent" } });
    return { job, run_key: runKey, status: "skipped", reason: "already_sent" };
  }
  // Grants jobs post only to #grants: no fallback to another channel.
  const channel = opts.grantsOnly ? grantsChannelId() : channelId();
  if (!channel) {
    const err = opts.grantsOnly
      ? "No channel: set SLACK_GRANTS_CHANNEL_ID (grants jobs never fall back to another channel)"
      : "No channel: set SLACK_RHYTHMS_CHANNEL_ID (or SLACK_BRAINDUMP_CHANNEL_ID)";
    await logRun(sb, { job, run_key: runKey, status: "error", error: err, detail: opts.detail });
    return { job, run_key: runKey, status: "error", error: err };
  }
  const runId = await logRun(sb, { job, run_key: runKey, status: "started", slack_channel: channel, detail: opts.detail });
  if (!runId) return { job, run_key: runKey, status: "error", error: "could not write run log; not posting" };

  // Phase 4: the agent may write the post from the same figures (off unless AGENT_ROUTINES lists the job).
  const written = routineEnabled(job) ? await agentRoutine(job, channel, runKey, msg, { key: adminKey() }) : null;
  const out = written ?? msg;
  const res = await postMessage(channel, out.text, out.blocks);
  if (!res.ok) {
    await finishRun(sb, runId, { status: "error", error: "slack: " + (res.error ?? "unknown") });
    return { job, run_key: runKey, status: "error", error: "slack: " + (res.error ?? "unknown") };
  }
  await finishRun(sb, runId, { status: "sent", slack_message_ts: res.ts ?? null, detail: { ...opts.detail, written_by: written ? "agent" : "template" } });
  return { job, run_key: runKey, status: "sent", slack_message_ts: res.ts };
}

// ── queries (null = failed -> "unavailable"; never 0) ───────────────────────

const MISSING_TABLE = new Set(["42P01", "PGRST205", "PGRST200"]);

type CountResult = { count: Count; missing: boolean };

async function countRows(
  sb: SupabaseClient,
  table: string,
  // deno-lint-ignore no-explicit-any
  filter: (q: any) => any = (q) => q,
): Promise<CountResult> {
  // A GET for at most one id, not a HEAD request: supabase-js reports a HEAD 404 (missing table) as
  // success with count null, which would hide the difference between "no such table" and "query failed".
  const { count, error, status } = await filter(sb.from(table).select("id", { count: "exact" })).limit(1);
  if (error) {
    const missing = status === 404 || MISSING_TABLE.has(error.code ?? "");
    if (!missing) console.error(`count ${table} failed: HTTP ${status}`, error.code ?? "", error.message ?? "");
    return { count: null, missing };
  }
  return { count: typeof count === "number" ? count : null, missing: false };
}

const INTAKE: Array<{ table: string; label: string; optional?: boolean }> = [
  { table: "ssa_applications", label: "SSA applications" },
  { table: "support_requests", label: "Chapter support requests" },
  { table: "registrations", label: "Event registrations" },
  { table: "network_signups", label: "Network signups" },
  { table: "program_interest", label: "Program interest" },
  { table: "affiliation_requests", label: "Affiliation requests" },
  { table: "newsletter_subscribers", label: "Newsletter subscribers", optional: true },
  { table: "form_responses", label: "Form responses", optional: true },
];

async function loadEvents(sb: SupabaseClient): Promise<EventRow[] | null> {
  // select("*") so this works before and after 018 adds show_in_catalog / archived / display_date.
  const { data, error } = await sb.from("events").select("*")
    .eq("is_current", true).neq("status", "rejected")
    .gt("starts_at", new Date(Date.now() - 86_400_000).toISOString())
    .order("starts_at", { ascending: true }).limit(500);
  if (error) {
    console.error("events query failed:", error.code, error.message);
    return null;
  }
  return (data ?? []) as EventRow[];
}

/** Headline numbers from metric_snapshots (migration 021). null when the tables are missing or the read failed. */
async function loadMetricLines(sb: SupabaseClient, now: Date): Promise<MetricLine[] | null> {
  const [defs, snaps] = await Promise.all([
    sb.from("metric_definitions").select("key, label, unit, freshness_hours").eq("org_id", USM_ORG).eq("status", "approved"),
    sb.from("metric_snapshots").select("metric_key, period, dims, value, computed_at").eq("org_id", USM_ORG).limit(2000),
  ]);
  if (defs.error || snaps.error) {
    console.error("metrics read failed:", defs.error?.message ?? snaps.error?.message);
    return null;
  }
  return pickMetricLines((defs.data ?? []) as MetricDefRow[], (snaps.data ?? []) as SnapshotRow[], now);
}

async function runPulse(sb: SupabaseClient, now: Date, dryRun: boolean): Promise<Outcome[]> {
  const d7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const d14 = new Date(now.getTime() - 14 * 86_400_000).toISOString();

  const intake: IntakeLine[] = [];
  await Promise.all(INTAKE.map(async (t, i) => {
    const [cur, prev] = await Promise.all([
      countRows(sb, t.table, (q) => q.gte("created_at", d7)),
      countRows(sb, t.table, (q) => q.gte("created_at", d14).lt("created_at", d7)),
    ]);
    if (t.optional && (cur.missing || prev.missing)) return; // table not present on this project
    intake[i] = { label: t.label, current: cur.count, previous: prev.count };
  }));

  const staged = (status: string) => countRows(sb, "staged_website_updates", (q) => q.eq("status", status));
  const [pending, editRequested, queued, published, generated7d, saved7d, openFlags] = await Promise.all([
    staged("pending_approval"),
    staged("edit_requested"),
    staged("approved_queued"),
    staged("published"),
    countRows(sb, "second_brain_saved_outputs", (q) => q.gte("created_at", d7)),
    countRows(sb, "second_brain_saved_outputs", (q) => q.gte("saved_at", d7)),
    countRows(sb, "second_brain_review_flags", (q) => q.eq("status", "open")),
  ]);

  let pendingItems: StagedSummary[] | null = null;
  {
    const { data, error } = await sb.from("staged_website_updates").select("page, section, summary")
      .eq("status", "pending_approval").order("created_at", { ascending: true }).limit(5);
    if (!error) pendingItems = (data ?? []) as StagedSummary[];
    else console.error("staged items failed:", error.message);
  }

  const [all, metrics] = await Promise.all([loadEvents(sb), loadMetricLines(sb, now)]);
  const events = all === null ? null : upcomingEvents(all, now, 30);

  const weekOf = etMostRecentWeekday(now, 1);
  const msg = buildPulseBlocks({
    weekOf,
    metrics,
    intake: intake.filter(Boolean),
    staged: { pending: pending.count, editRequested: editRequested.count, queued: queued.count, published: published.count, pendingItems },
    brain: { generated7d: generated7d.count, saved7d: saved7d.count, openFlags: openFlags.count },
    events,
    now,
  });
  return [await deliver(sb, "leadership_pulse", pulseRunKey(now), msg, { dryRun, detail: { week_of: weekOf, events: events?.length ?? null } })];
}

async function runCountdown(sb: SupabaseClient, now: Date, dryRun: boolean): Promise<Outcome[]> {
  const all = await loadEvents(sb);
  if (all === null) {
    const key = `event_countdown:${etParts(now).date}:query_failed`;
    await logRun(sb, { job: "event_countdown", run_key: key, status: "error", error: "events query failed" });
    return [{ job: "event_countdown", run_key: key, status: "error", error: "events query failed" }];
  }
  const due = countdownsDue(all, now);
  if (!due.length) return [{ job: "event_countdown", run_key: "event_countdown:none", status: "skipped", reason: "no milestones due" }];
  const out: Outcome[] = [];
  for (const c of due) {
    const msg = buildCountdownBlocks(c, siteUrl());
    out.push(await deliver(sb, "event_countdown", c.runKey, msg, {
      dryRun,
      detail: { event_id: c.event.id, milestone: c.milestone, days_left: c.daysLeft },
    }));
  }
  return out;
}

const SOURCE_COLS = "id, title, notion_database, notion_url, source_url, trust_level, source_type, currency, captured_at, updated_at, last_synced_at";

async function runSweeper(sb: SupabaseClient, now: Date, dryRun: boolean): Promise<Outcome[]> {
  const [unknownTotal, flagsTotal] = await Promise.all([
    countRows(sb, "second_brain_sources", (q) => q.eq("currency", "Unknown")),
    countRows(sb, "second_brain_review_flags", (q) => q.eq("status", "open")),
  ]);

  let unknownItems: SourceRow[] | null = null;
  {
    const { data, error } = await sb.from("second_brain_sources").select(SOURCE_COLS)
      .eq("currency", "Unknown").order("notion_database", { ascending: true }).order("title", { ascending: true }).limit(10);
    if (!error) unknownItems = (data ?? []) as SourceRow[];
    else console.error("unknown sources failed:", error.message);
  }

  let flags: SweeperFlags = null;
  {
    const { data, error } = await sb.from("second_brain_review_flags").select("flag_type, source_titles, created_at")
      .eq("status", "open").order("created_at", { ascending: true }).limit(10);
    if (!error) flags = (data ?? []) as NonNullable<SweeperFlags>;
    else console.error("review flags failed:", error.message);
  }

  // Age needs coalesce(captured_at, updated_at, last_synced_at), which PostgREST cannot filter on,
  // so page through Current sources and compute it here.
  let stale: ReturnType<typeof staleSources> | null = null;
  {
    const rows: SourceRow[] = [];
    let failed = false;
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error } = await sb.from("second_brain_sources").select(SOURCE_COLS)
        .eq("currency", "Current").order("id", { ascending: true }).range(from, from + 999);
      if (error) {
        console.error("current sources failed:", error.message);
        failed = true;
        break;
      }
      rows.push(...((data ?? []) as SourceRow[]));
      if (!data || data.length < 1000) break;
    }
    if (!failed) stale = staleSources(rows, now);
  }

  const weekOf = etMostRecentWeekday(now, 3);
  const msg = buildSweeperBlocks({
    weekOf,
    unknownTotal: unknownTotal.count,
    unknownItems,
    flagsTotal: flagsTotal.count,
    flags,
    staleTotal: stale ? stale.length : null,
    staleItems: stale,
    now,
  });
  return [await deliver(sb, "freshness_sweeper", sweeperRunKey(now), msg, {
    dryRun,
    detail: { week_of: weekOf, unknown: unknownTotal.count, open_flags: flagsTotal.count, stale: stale?.length ?? null },
  })];
}

type SweeperFlags = Array<{ flag_type: string | null; source_titles: string[] | null; created_at: string | null }> | null;

// ── grants jobs (#grants only) ──────────────────────────────────────────────

const GRANT_COLS = "id, title, funder, amount, amount_note, currency, deadline, deadline_raw, deadline_needs_review, decision_date, " +
  "report_due, stage, notion_url, notion_page_id, notion_kind, pipeline_decision, is_placeholder, is_example, draft_zero_checklist, " +
  "slack_channel, slack_thread_ts";

async function loadGrants(sb: SupabaseClient): Promise<GrantRow[] | null> {
  const { data, error } = await sb.from("grants").select(GRANT_COLS).order("deadline", { ascending: true, nullsFirst: false }).limit(1000);
  if (error) {
    console.error("grants query failed:", error.code, error.message);
    return null;
  }
  return (data ?? []) as unknown as GrantRow[];
}

async function runGrantsCountdown(sb: SupabaseClient, now: Date, dryRun: boolean): Promise<Outcome[]> {
  const job: Job = "grants_deadline_countdown";
  const grants = await loadGrants(sb);
  if (grants === null) {
    const key = `${job}:${etParts(now).date}:query_failed`;
    await logRun(sb, { job, run_key: key, status: "error", error: "grants query failed", dry_run: dryRun });
    return [{ job, run_key: key, status: "error", error: "grants query failed" }];
  }
  const due = grantCountdownsDue(grants, now);
  if (!due.length) {
    const key = `${job}:${etParts(now).date}:none`;
    await logRun(sb, { job, run_key: key, status: "skipped", dry_run: dryRun, detail: { reason: "no milestones due" } });
    return [{ job, run_key: key, status: "skipped", reason: "no milestones due" }];
  }
  const out: Outcome[] = [];
  for (const c of due) {
    const r = await deliver(sb, job, c.runKey, buildGrantCountdown(c), {
      dryRun,
      grantsOnly: true,
      detail: { grant_id: c.grant.id, kind: c.kind, milestone: c.milestone, days_left: c.daysLeft, date: c.date },
    });
    if (r.status === "sent" && r.slack_message_ts) {
      const { error } = await sb.from("grants")
        .update({ slack_channel: grantsChannelId(), slack_thread_ts: r.slack_message_ts })
        .eq("id", c.grant.id);
      if (error) console.warn("grants slack thread update failed:", error.message);
    }
    out.push(r);
  }
  return out;
}

async function runGrantsDigest(sb: SupabaseClient, now: Date, dryRun: boolean): Promise<Outcome[]> {
  const grants = await loadGrants(sb);
  const weekOf = etMostRecentWeekday(now, 1);
  const msg = buildGrantDigest({ weekOf, now, grants });
  return [await deliver(sb, "grants_weekly_digest", grantDigestRunKey(now), msg, {
    dryRun,
    grantsOnly: true,
    detail: { week_of: weekOf, grants: grants?.filter((g) => !g.is_placeholder).length ?? null, blocks: msg.blocks.length },
  })];
}

const RUNNERS: Record<Job, (sb: SupabaseClient, now: Date, dryRun: boolean) => Promise<Outcome[]>> = {
  leadership_pulse: runPulse,
  event_countdown: runCountdown,
  freshness_sweeper: runSweeper,
  grants_deadline_countdown: runGrantsCountdown,
  grants_weekly_digest: runGrantsDigest,
};

function runKeyFor(job: Job, now: Date): string {
  if (job === "leadership_pulse") return pulseRunKey(now);
  if (job === "freshness_sweeper") return sweeperRunKey(now);
  if (job === "grants_weekly_digest") return grantDigestRunKey(now);
  return `${job}:${etParts(now).date}`;
}

// ── HTTP entry ──────────────────────────────────────────────────────────────

const truthy = (v: string | null) => v !== null && ["1", "true", "yes"].includes(v.toLowerCase());

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const secret = env("CRON_SECRET");
  if (!secret) return json({ error: "CRON_SECRET not configured" }, 503);
  if (!timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);

  const url = new URL(req.url);
  const jobParam = url.searchParams.get("job");
  if (jobParam && !isJob(jobParam)) return json({ error: "Unknown job", jobs: JOBS }, 400);
  const dryRun = truthy(url.searchParams.get("dry_run"));
  const force = truthy(url.searchParams.get("force"));

  if (!env("SUPABASE_URL") || !adminKey()) return json({ error: "Supabase service credentials missing" }, 503);
  const sb = db();
  const now = new Date();

  const jobs: Job[] = jobParam ? [jobParam as Job] : [...JOBS];
  const results: Outcome[] = [];
  for (const job of jobs) {
    if (!force && !dryRun && !inWindow(job, now)) {
      // Expected once per cron day: one of the two UTC slots is outside the New York hour.
      if (jobParam) results.push({ job, run_key: runKeyFor(job, now), status: "skipped", reason: "outside_window" });
      continue;
    }
    try {
      results.push(...await RUNNERS[job](sb, now, dryRun));
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      console.error(job, "failed:", msg);
      await logRun(sb, { job, run_key: runKeyFor(job, now), status: "error", error: msg.slice(0, 500), dry_run: dryRun });
      results.push({ job, run_key: runKeyFor(job, now), status: "error", error: msg });
    }
  }

  const status = results.length === 0 ? "skipped" : results.every((r) => r.status === "error") ? "error" : "ok";
  return json({ status, dry_run: dryRun, force, results }, 200);
});
