// usm-metrics: daily Google Sheets sync + validator (migration 021).
//
// For every active org_sources row of kind 'sheet' it reads the current tabs, validates them against the
// row's config (required columns, numeric cells), upserts the sheet metrics into metric_snapshots
// (students_reached, events_this_term, active_chapters), writes one sync_runs row per source, and posts
// ONE plain message to #leadership-pulse listing tab › row › column for any new problem. An unchanged
// set of problems is not re-posted. Messages never contain a cell value (the SSA sheet holds PII).
//
// ?job=alerts (migration 025): checks active alert_rules against metric_snapshots and posts one message
// for rules that just started firing. Runs hourly after the SQL refresh.
//
// Called by pg_cron through public.invoke_usm_metrics('sheets' | 'alerts') with header x-cron-secret.
// Deploy with --no-verify-jwt: the cron secret is the only auth.
//   ?dry_run=true   read, validate and compute; write nothing; return the alert text instead of posting
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.8";
import { googleConfigured, quoteTab, readSheetMeta, readSheetValues } from "../_shared/google.ts";
import { buildAlertPost, evaluate, type AlertRule, type Snapshot } from "./alerts.ts";
import { buildAlert, issuesHash, pickTabs, processSource, type SheetSource, type SourceResult, type TabValues } from "./sheets.ts";

function env(name: string): string {
  return (Deno.env.get(name) ?? "").trim();
}

function adminKey(): string {
  try {
    const secrets = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}") as Record<string, string>;
    return secrets["default"] ?? Object.values(secrets)[0] ?? env("SUPABASE_SERVICE_ROLE_KEY");
  } catch {
    return env("SUPABASE_SERVICE_ROLE_KEY");
  }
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

/** #leadership-pulse. The pulse itself posts to SLACK_RHYTHMS_CHANNEL_ID, so fall back to that. */
function alertChannel(): string | null {
  return env("SLACK_LEADERSHIP_PULSE_CHANNEL_ID") || env("SLACK_RHYTHMS_CHANNEL_ID") || null;
}

async function postText(channel: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const token = env("SLACK_BOT_TOKEN");
  if (!token) return { ok: false, error: "no_token" };
  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel, text, unfurl_links: false, unfurl_media: false }),
    });
    return await res.json().catch(() => ({ ok: false, error: "bad_json" }));
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const MAX_ROWS = 3000;

async function readTabs(src: SheetSource, now: Date): Promise<TabValues[]> {
  const meta = await readSheetMeta(src.external_id);
  let titles = pickTabs(meta.tabs.map((t) => t.title), src.config.tab_rule, now);
  // latest_year: newest tab, plus the one before it in case the newest has no responses yet.
  if (src.config.tab_rule === "latest_year") titles = titles.slice(0, 2);
  const out: TabValues[] = [];
  for (const title of titles) {
    const v = await readSheetValues(src.external_id, quoteTab(title) + "!A1:Z" + MAX_ROWS);
    out.push({ title, startRow: v.startRow, values: v.values });
  }
  return out;
}

interface RunOutcome {
  source: string;
  status: "ok" | "warn" | "error";
  rows: number;
  tabs: string[];
  issues: number;
  new_issues: boolean;
  metrics: number;
  error?: string;
}

// Sources of every org are synced into that org's snapshots; only USM's go to USM's Slack channel.
// Other orgs see their sync results on /portal/setup (sync_runs is org-scoped).
const USM_ORG = "00000000-0000-4000-8000-000000000001";

async function lastAlertedHash(sb: SupabaseClient, source: string, org: string): Promise<string | null> {
  const { data } = await sb.from("sync_runs").select("issues_hash, alerted").eq("source_key", source).eq("org_id", org)
    .order("ran_at", { ascending: false }).limit(1);
  // The most recent run's hash is what the channel last saw (it was alerted, or it matched the one before).
  return (data?.[0]?.issues_hash as string | null) ?? null;
}

async function runSheets(sb: SupabaseClient, now: Date, dryRun: boolean) {
  const { data: sources, error } = await sb.from("org_sources").select("org_id, key, name, external_id, config")
    .eq("kind", "sheet").eq("active", true).order("key");
  if (error) throw new Error("org_sources read failed: " + error.message);

  const outcomes: RunOutcome[] = [];
  const toAlert: SourceResult[] = [];
  const pending: Array<{ row: Record<string, unknown> }> = [];

  for (const s of (sources ?? []) as (SheetSource & { org_id: string })[]) {
    const org = s.org_id ?? USM_ORG;
    let result: SourceResult;
    try {
      result = processSource(s, await readTabs(s, now));
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      outcomes.push({ source: s.key, status: "error", rows: 0, tabs: [], issues: 0, new_issues: false, metrics: 0, error: msg });
      pending.push({ row: { org_id: org, source_key: s.key, status: "error", rows_synced: 0, errors: [{ tab: null, row: null, column: null, problem: msg }], detail: {} } });
      continue;
    }
    const hash = await issuesHash(result.issues);
    const isNew = hash !== null && hash !== await lastAlertedHash(sb, s.key, org);
    if (isNew && org === USM_ORG) toAlert.push(result);

    if (!dryRun && result.metrics.length) {
      const { error: upErr } = await sb.from("metric_snapshots").upsert(
        result.metrics.map((m) => ({ ...m, org_id: org, computed_at: now.toISOString() })),
        { onConflict: "org_id,metric_key,period,dims" },
      );
      if (upErr) console.error("metric_snapshots upsert failed:", upErr.message);
    }
    outcomes.push({
      source: s.key,
      status: result.issues.length ? "warn" : "ok",
      rows: result.rowsSynced,
      tabs: result.tabsRead,
      issues: result.issues.length,
      new_issues: isNew,
      metrics: result.metrics.length,
    });
    pending.push({
      row: {
        org_id: org,
        source_key: s.key,
        status: result.issues.length ? "warn" : "ok",
        rows_synced: result.rowsSynced,
        errors: result.issues,
        issues_hash: hash,
        alerted: false,
        detail: { tabs: result.tabsRead, metrics: result.metrics.map((m) => ({ key: m.metric_key, period: m.period, value: m.value })) },
      },
    });
  }

  const alert = buildAlert(toAlert);
  let posted = false;
  let postError: string | null = null;
  if (alert && !dryRun) {
    const ch = alertChannel();
    if (!ch) postError = "No channel: set SLACK_LEADERSHIP_PULSE_CHANNEL_ID (or SLACK_RHYTHMS_CHANNEL_ID)";
    else {
      const r = await postText(ch, alert);
      posted = r.ok;
      if (!r.ok) postError = r.error ?? "post failed";
    }
  }

  if (!dryRun) {
    const alertedKeys = new Set(posted ? toAlert.map((r) => r.source) : []);
    for (const p of pending) {
      const usm = p.row.org_id === USM_ORG;
      const row: Record<string, unknown> = { ...p.row, alerted: usm && alertedKeys.has(String(p.row.source_key)) };
      // If the post failed, forget the hash so tomorrow's run tries again.
      if (usm && !posted && toAlert.some((r) => r.source === row.source_key)) row.issues_hash = null;
      const { error: insErr } = await sb.from("sync_runs").insert(row);
      if (insErr) console.error("sync_runs insert failed:", insErr.message);
    }
  }

  return { outcomes, alert, posted, post_error: postError };
}

async function runAlerts(sb: SupabaseClient, now: Date, dryRun: boolean) {
  const { data: rules, error } = await sb.from("alert_rules")
    .select("id, name, metric_key, dims, op, threshold, message, href, last_firing").eq("active", true)
    .eq("org_id", USM_ORG); // alerts post to USM's channels; other orgs' rules wait for their own Slack
  if (error) throw new Error("alert_rules read failed: " + error.message);
  if (!rules?.length) return { rules: 0, firing: 0, alert: null, posted: false, post_error: null };
  const keys = Array.from(new Set(rules.map((r) => r.metric_key as string)));
  const [{ data: snaps, error: sErr }, { data: defs }] = await Promise.all([
    sb.from("metric_snapshots").select("metric_key, period, dims, value, computed_at").eq("org_id", USM_ORG).in("metric_key", keys),
    sb.from("metric_definitions").select("key, label").eq("org_id", USM_ORG).in("key", keys),
  ]);
  if (sErr) throw new Error("metric_snapshots read failed: " + sErr.message);
  const evals = evaluate(rules as AlertRule[], (snaps ?? []) as Snapshot[]);
  const labels = Object.fromEntries((defs ?? []).map((d) => [d.key as string, d.label as string]));
  const alert = buildAlertPost(evals, labels, env("SITE_URL") || null);

  let posted = false;
  let postError: string | null = null;
  if (alert && !dryRun) {
    const ch = alertChannel();
    if (!ch) postError = "No channel: set SLACK_LEADERSHIP_PULSE_CHANNEL_ID (or SLACK_RHYTHMS_CHANNEL_ID)";
    else {
      const r = await postText(ch, alert);
      posted = r.ok;
      if (!r.ok) postError = r.error ?? "post failed";
    }
  }
  if (!dryRun) {
    for (const e of evals) {
      // If the post failed, keep last_firing false so the next run tries again.
      const firing = e.notify && !posted ? false : e.firing;
      const { error: uErr } = await sb.from("alert_rules").update({
        last_firing: firing,
        last_value: e.value,
        last_checked_at: now.toISOString(),
        ...(e.notify && posted ? { last_fired_at: now.toISOString() } : {}),
      }).eq("id", e.rule.id);
      if (uErr) console.error("alert_rules update failed:", uErr.message);
    }
  }
  return { rules: rules.length, firing: evals.filter((e) => e.firing).length, alert, posted, post_error: postError };
}

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const secret = env("CRON_SECRET");
  if (!secret) return json({ error: "CRON_SECRET not configured" }, 503);
  if (!timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);

  const url = new URL(req.url);
  const job = url.searchParams.get("job") ?? "sheets";
  if (job !== "sheets" && job !== "alerts") return json({ error: "Unknown job", jobs: ["sheets", "alerts"] }, 400);
  const dryRun = ["1", "true", "yes"].includes((url.searchParams.get("dry_run") ?? "").toLowerCase());

  if (!env("SUPABASE_URL") || !adminKey()) return json({ error: "Supabase service credentials missing" }, 503);
  const sb = createClient(env("SUPABASE_URL"), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  if (job === "alerts") {
    try {
      return json({ status: "ok", job, dry_run: dryRun, ...await runAlerts(sb, new Date(), dryRun) });
    } catch (e) {
      console.error("usm-metrics alerts failed:", (e as Error).message);
      return json({ status: "error", error: (e as Error).message }, 500);
    }
  }
  if (!googleConfigured()) return json({ error: "GOOGLE_SERVICE_ACCOUNT_JSON not configured" }, 503);

  try {
    return json({ status: "ok", dry_run: dryRun, ...await runSheets(sb, new Date(), dryRun) });
  } catch (e) {
    console.error("usm-metrics failed:", (e as Error).message);
    return json({ status: "error", error: (e as Error).message }, 500);
  }
});
