// second-brain-grants-sync: Notion Grants -> public.grants, keyed on the dashless notion_page_id.
//
// Deploy with --no-verify-jwt. The x-cron-secret header (CRON_SECRET) is the only auth.
//   ?dry_run=true   read Notion, compute the plan, write nothing, return the plan
//
// Rules (see _shared/grants.ts):
// - Owner is never read. Notes are written only when a row is first created.
// - Deadline: the Notion Deadline date, else the deadline phrase from Notes kept verbatim in
//   deadline_raw, with deadline_needs_review. A year is never inferred.
// - Stage: kept when the portal or Slack moved it after the last sync. Otherwise Notion wins.
// - Rows missing from Notion are never deleted. The "Other submitted grants (...)" row is
//   is_placeholder = true.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.8";
import { type ExistingGrant, type MappedGrant, mapNotionGrant, mergeForUpdate } from "../_shared/grants.ts";
import { fetchPageSummary, funderIds, NotionError, notionKey, queryGrantPages, readGrantPage } from "../_shared/notion.ts";

const env = (n: string) => (Deno.env.get(n) ?? "").trim();

function adminKey(): string {
  try {
    const s = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
    return s["default"] ?? Object.values(s)[0] ?? env("SUPABASE_SERVICE_ROLE_KEY");
  } catch {
    return env("SUPABASE_SERVICE_ROLE_KEY");
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json" } });

const DEFAULT_CHECKLIST = [
  "Create platform account",
  "Read open application",
  "Collect all questions",
  "Answer in Google Doc",
  "Flag anything unsure",
].map((item) => ({ item, done: false }));

async function loadNotion(): Promise<MappedGrant[]> {
  const pages = await queryGrantPages();
  const cache = new Map<string, Promise<{ title: string | null; url: string | null }>>();
  const out: MappedGrant[] = [];
  for (const page of pages) {
    const funders = [];
    for (const id of funderIds(page)) {
      if (!cache.has(id)) cache.set(id, fetchPageSummary(id).catch(() => ({ title: null, url: null })));
      funders.push(await cache.get(id)!);
    }
    out.push(mapNotionGrant(readGrantPage(page, funders)));
  }
  return out;
}

/** What a dry run reports: titles and decisions only. No notes, no requirements. */
function summarize(m: MappedGrant) {
  return {
    title: m.title,
    funder: m.funder,
    stage: m.stage,
    deadline: m.deadline,
    deadline_raw: m.deadline_raw,
    deadline_needs_review: m.deadline_needs_review,
    currency: m.currency,
    is_placeholder: m.is_placeholder,
  };
}

async function sync(sb: SupabaseClient, dryRun: boolean) {
  const mapped = await loadNotion();
  const { data: existingRows, error } = await sb.from("grants")
    .select("id, notion_page_id, stage, stage_changed_at, notion_last_synced_at, deadline")
    .not("notion_page_id", "is", null);
  if (error) throw new Error("grants read failed: " + error.message);
  const existing = new Map<string, ExistingGrant>();
  for (const r of (existingRows ?? []) as ExistingGrant[]) existing.set(String(r.notion_page_id).replace(/-/g, "").toLowerCase(), r);

  const syncedAt = new Date().toISOString();
  const inserts: ReturnType<typeof summarize>[] = [];
  const updates: Array<{ title: string; changed: string[] }> = [];
  const stageKept: Array<{ title: string; kept: string; notion: string }> = [];
  const errors: Array<{ title: string; error: string }> = [];
  let insertedOk = 0;
  let updatedOk = 0;

  for (const m of mapped) {
    const e = existing.get(m.notion_page_id);
    if (!e) {
      inserts.push(summarize(m));
      if (dryRun) continue;
      const { error: insErr } = await sb.from("grants").insert({
        ...m,
        draft_zero_checklist: DEFAULT_CHECKLIST,
        notion_last_synced_at: syncedAt,
      });
      if (insErr) errors.push({ title: m.title, error: insErr.message });
      else insertedOk++;
      continue;
    }
    const { patch, stageKept: kept } = mergeForUpdate(e, m, syncedAt);
    if (kept) stageKept.push({ title: m.title, kept: String(e.stage), notion: m.stage });
    updates.push({ title: m.title, changed: Object.keys(patch).filter((k) => k !== "notion_last_synced_at") });
    if (dryRun) continue;
    const { error: upErr } = await sb.from("grants").update(patch).eq("id", e.id);
    if (upErr) errors.push({ title: m.title, error: upErr.message });
    else updatedOk++;
  }

  const seen = new Set(mapped.map((m) => m.notion_page_id));
  const missingFromNotion = [...existing.keys()].filter((k) => !seen.has(k)).length;

  return {
    status: errors.length ? (errors.length === mapped.length ? "error" : "partial") : "ok",
    dry_run: dryRun,
    notion_rows: mapped.length,
    placeholders: mapped.filter((m) => m.is_placeholder).length,
    needs_review: mapped.filter((m) => m.deadline_needs_review).length,
    inserted: insertedOk,
    updated: updatedOk,
    to_insert: inserts,
    to_update: updates.length,
    stage_kept_local: stageKept,
    missing_from_notion_kept: missingFromNotion,
    errors,
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const secret = env("CRON_SECRET");
  if (!secret) return json({ error: "CRON_SECRET not configured" }, 503);
  if (!timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);
  if (!notionKey()) return json({ error: "NOTION_API_KEY not configured" }, 503);
  if (!env("SUPABASE_URL") || !adminKey()) return json({ error: "Supabase service credentials missing" }, 503);

  const dryRun = ["1", "true", "yes"].includes((new URL(req.url).searchParams.get("dry_run") ?? "").toLowerCase());
  const sb = createClient(env("SUPABASE_URL"), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    return json(await sync(sb, dryRun));
  } catch (e) {
    const status = e instanceof NotionError ? (e.status === 401 || e.status === 404 ? 502 : e.status) : 500;
    console.error("grants sync failed:", (e as Error).message);
    return json({ status: "error", error: (e as Error).message }, status >= 400 ? status : 500);
  }
});
