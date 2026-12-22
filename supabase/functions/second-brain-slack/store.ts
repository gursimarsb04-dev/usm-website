// Supabase persistence for the Slack bot (tables from migration 017).
// Every helper fails soft (logs and continues) so a missing table never takes the bot down mid-demo,
// except where the caller needs the row (getOutput).
import { adminClient } from "./brain.ts";
import { type PriorReply, readSourceMap } from "./memory.ts";
import type { KnownSheet } from "./tools.ts";
import type { Workflow } from "./text.ts";

const memorySeen = new Map<string, number>();
function memoryClaim(key: string): boolean {
  const now = Date.now();
  for (const [k, t] of memorySeen) if (now - t > 15 * 60_000) memorySeen.delete(k);
  if (memorySeen.has(key)) return false;
  memorySeen.set(key, now);
  return true;
}

/**
 * Claim a key exactly once across all Edge Function instances.
 * Returns false if another delivery already claimed it. Falls back to per-instance memory if the table is missing.
 */
export async function claimOnce(key: string): Promise<boolean> {
  if (!memoryClaim(key)) return false;
  const db = adminClient();
  const { error } = await db.from("slack_event_dedup").insert({ event_key: key });
  if (!error) {
    if (Math.random() < 0.02) {
      const cutoff = new Date(Date.now() - 3 * 86400_000).toISOString();
      await db.from("slack_event_dedup").delete().lt("created_at", cutoff);
    }
    return true;
  }
  if (error.code === "23505") return false; // unique violation: already handled
  console.warn("claimOnce: dedup table unavailable, using memory only:", error.message);
  return true;
}

export interface TrackedThread {
  channel_id: string;
  thread_ts: string;
  last_workflow: Workflow | null;
  reply_count: number;
  updated_at: string;
}

export async function getTrackedThread(channel: string, threadTs: string): Promise<TrackedThread | null> {
  const { data, error } = await adminClient()
    .from("slack_bot_threads")
    .select("channel_id, thread_ts, last_workflow, reply_count, updated_at")
    .eq("channel_id", channel)
    .eq("thread_ts", threadTs)
    .maybeSingle();
  if (error) {
    console.warn("getTrackedThread failed:", error.message);
    return null;
  }
  return data as TrackedThread | null;
}

export async function trackThread(channel: string, threadTs: string, workflow: Workflow | null) {
  const db = adminClient();
  const existing = await getTrackedThread(channel, threadTs);
  const row = {
    channel_id: channel,
    thread_ts: threadTs,
    last_workflow: workflow ?? existing?.last_workflow ?? null,
    reply_count: (existing?.reply_count ?? 0) + 1,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("slack_bot_threads").upsert(row, { onConflict: "channel_id,thread_ts" });
  if (error) console.warn("trackThread failed:", error.message);
}

export type OutputCategory = "answer" | "grant" | "ad_set" | "website_update" | "event_pack" | "other";
export type OutputStatus = "draft" | "saved" | "ad_queue" | "approved_queued" | "edit_requested" | "archived";

export function categoryFor(w: Workflow): OutputCategory {
  return ({ answer: "answer", grants: "grant", ads: "ad_set", website: "website_update", event: "event_pack" } as const)[w];
}

export interface SourceRef {
  n: number;
  source_id: string;
  title: string;
  url: string | null;
  trust_level: string;
  currency: string;
}

export interface OutputRow {
  id: string;
  category: OutputCategory;
  title: string;
  content: string;
  status: OutputStatus;
  saved_by: string | null;
  slack_channel: string | null;
  slack_thread_ts: string | null;
  slack_message_ts: string | null;
  sources: SourceRef[];
  // deno-lint-ignore no-explicit-any
  metadata: Record<string, any>;
  second_brain_source_id: string | null;
  staged_update_id: string | null;
}

export async function createOutput(row: {
  category: OutputCategory;
  title: string;
  content: string;
  requested_by: string | null;
  slack_channel: string;
  slack_thread_ts: string;
  sources: SourceRef[];
  // deno-lint-ignore no-explicit-any
  metadata?: Record<string, any>;
  parent_output_id?: string | null;
}): Promise<string | null> {
  const { data, error } = await adminClient()
    .from("second_brain_saved_outputs")
    .insert({ ...row, metadata: row.metadata ?? {}, status: "draft" })
    .select("id")
    .single();
  if (error) {
    console.error("createOutput failed:", error.message);
    return null;
  }
  return data.id as string;
}

export async function getOutput(id: string): Promise<OutputRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await adminClient().from("second_brain_saved_outputs").select("*").eq("id", id).maybeSingle();
  if (error) {
    console.error("getOutput failed:", error.message);
    return null;
  }
  return data as OutputRow | null;
}

export async function updateOutput(id: string, patch: Record<string, unknown>) {
  const { error } = await adminClient().from("second_brain_saved_outputs").update(patch).eq("id", id);
  if (error) console.error("updateOutput failed:", error.message);
  return !error;
}

export async function createStagedUpdate(row: {
  page: string;
  section: string;
  summary: string;
  current_copy: string;
  proposed_copy: string;
  review_flags: string[];
  requested_by: string | null;
  slack_channel: string;
  slack_thread_ts: string;
  output_id: string | null;
}): Promise<string | null> {
  const { data, error } = await adminClient().from("staged_website_updates").insert(row).select("id").single();
  if (error) {
    console.error("createStagedUpdate failed:", error.message);
    return null;
  }
  return data.id as string;
}

export async function approveStagedUpdate(id: string, approvedBy: string) {
  const { error } = await adminClient()
    .from("staged_website_updates")
    .update({ status: "approved_queued", approved_by: approvedBy, approved_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error("approveStagedUpdate failed:", error.message);
  return !error;
}

export async function setStagedMessageTs(id: string, ts: string) {
  const { error } = await adminClient().from("staged_website_updates").update({ slack_message_ts: ts }).eq("id", id);
  if (error) console.warn("setStagedMessageTs failed:", error.message);
}

export async function createReviewFlag(row: {
  note: string;
  source_ids: string[];
  source_titles: string[];
  output_id: string | null;
  flagged_by: string;
  slack_channel: string;
  slack_thread_ts: string;
}) {
  const { error } = await adminClient().from("second_brain_review_flags").insert({ ...row, flag_type: "outdated" });
  if (error) console.error("createReviewFlag failed:", error.message);
  return !error;
}

/** Live website copy for the Website Change workflow (published + current rows only). */
export async function loadWebsiteCopy(limitChars = 9000): Promise<string> {
  const db = adminClient();
  const out: string[] = [];
  const [sections, programs] = await Promise.all([
    db.from("page_sections").select("page_path, slug, heading, body").eq("published", true).eq("is_current", true).order("page_path").order("sort_order").limit(80),
    db.from("programs_content").select("slug, title, summary").eq("published", true).eq("is_current", true).order("sort_order").limit(40),
  ]);
  if (sections.error) console.warn("page_sections read failed:", sections.error.message);
  for (const s of sections.data ?? []) {
    out.push("[page_sections] page " + (s.page_path ?? "?") + " / section " + (s.slug ?? "?") + "\nHeading: " + (s.heading ?? "") + "\n" + String(s.body ?? "").slice(0, 700));
  }
  if (programs.error) console.warn("programs_content read failed:", programs.error.message);
  for (const p of programs.data ?? []) {
    out.push("[programs_content] /programs / " + p.slug + "\nTitle: " + p.title + "\n" + String(p.summary ?? "").slice(0, 500));
  }
  let text = "";
  for (const piece of out) {
    if (text.length + piece.length > limitChars) break;
    text += (text ? "\n\n" : "") + piece;
  }
  return text;
}

/**
 * The bot's most recent replies in a thread (newest first) with the exact numbered source map each one
 * was generated from (metadata.source_map). Keyed by channel + thread_ts; each row carries its own
 * slack_message_ts. Uses the existing second_brain_saved_outputs table (no migration needed).
 */
export async function loadThreadReplies(channel: string, threadTs: string, limit = 3): Promise<PriorReply[]> {
  const { data, error } = await adminClient()
    .from("second_brain_saved_outputs")
    .select("title, content, slack_message_ts, metadata, created_at")
    .eq("slack_channel", channel)
    .eq("slack_thread_ts", threadTs)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("loadThreadReplies failed:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    message_ts: r.slack_message_ts ?? null,
    title: String(r.title ?? ""),
    content: String(r.content ?? ""),
    created_at: r.created_at,
    sources: readSourceMap(r.metadata?.source_map),
  }));
}

let knownSheetsCache: { at: number; sheets: KnownSheet[] } | null = null;

/**
 * Spreadsheets the bot names in its Drive tool descriptions: active org_sources rows of kind 'sheet'
 * (migration 021). Cached for 10 minutes per instance; an empty list if the table is missing.
 */
export async function loadKnownSheets(): Promise<KnownSheet[]> {
  if (knownSheetsCache && Date.now() - knownSheetsCache.at < 10 * 60_000) return knownSheetsCache.sheets;
  const { data, error } = await adminClient()
    .from("org_sources").select("name, external_id, hint").eq("org_id", "00000000-0000-4000-8000-000000000001") // USM's own sheets only
    .eq("kind", "sheet").eq("active", true).order("name");
  if (error) {
    console.warn("org_sources read failed:", error.message);
    return [];
  }
  const sheets = (data ?? []).map((r) => ({ name: String(r.name), id: String(r.external_id), hint: r.hint ? String(r.hint) : null }));
  knownSheetsCache = { at: Date.now(), sheets };
  return sheets;
}
