// Shared helpers for USM Second Brain Edge Functions.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.8";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-slack-signature, x-slack-request-timestamp",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseJsonEnv(name: string): Record<string, string> {
  try {
    const raw = Deno.env.get(name);
    if (!raw) return {};
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function supabaseUrl(): string {
  return Deno.env.get("SUPABASE_URL") ?? "";
}

/** Server-side admin key: prefer new secret keys, fall back to legacy service_role. */
export function adminKey(): string {
  const secrets = parseJsonEnv("SUPABASE_SECRET_KEYS");
  return secrets["default"] ?? Object.values(secrets)[0] ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

/** Public key usable for user-scoped (RLS) clients. */
export function publicKey(): string {
  const pubs = parseJsonEnv("SUPABASE_PUBLISHABLE_KEYS");
  return pubs["default"] ?? Object.values(pubs)[0] ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

/** All keys that count as a privileged server caller. */
function privilegedKeys(): string[] {
  const out = new Set<string>();
  for (const v of Object.values(parseJsonEnv("SUPABASE_SECRET_KEYS"))) if (typeof v === "string" && v) out.add(v);
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) out.add(legacy);
  return [...out];
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

export function bearerToken(req: Request): string | null {
  const h = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!h) return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

export function isPrivilegedToken(token: string | null): boolean {
  if (!token) return false;
  return privilegedKeys().some((k) => timingSafeEqual(token, k));
}

/**
 * Server-side backfill token stored in the locked second_brain_private schema.
 * Lets the database itself call ingest/search through pg_net without exposing the service role key.
 * Checked via a service-role-only RPC that compares SHA-256 digests.
 */
export async function isInternalToken(token: string | null): Promise<boolean> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return false;
  const { data, error } = await adminClient().rpc("second_brain_check_ingest_token", { candidate: token });
  if (error) {
    console.error("internal token check failed", error.message);
    return false;
  }
  return data === true;
}

export async function isServiceCaller(token: string | null): Promise<boolean> {
  return isPrivilegedToken(token) || (await isInternalToken(token));
}

export function adminClient(): SupabaseClient {
  return createClient(supabaseUrl(), adminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Decode JWT payload without verifying (only used to reject anon/service tokens early). */
export function jwtRole(token: string): string | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const pad = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(pad + "=".repeat((4 - (pad.length % 4)) % 4)));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

export type DirectorCheck =
  | { ok: true; kind: "service" | "director"; userId?: string }
  | { ok: false; status: 401 | 403; error: string };

/** Allow service/secret key callers, or a signed-in Supabase user who passes is_director(). */
export async function requireServiceOrDirector(req: Request): Promise<DirectorCheck> {
  const token = bearerToken(req);
  if (!token) return { ok: false, status: 401, error: "Missing Authorization bearer token" };
  if (await isServiceCaller(token)) return { ok: true, kind: "service" };
  if (token.split(".").length !== 3) return { ok: false, status: 401, error: "Invalid token" };
  const role = jwtRole(token);
  if (role === "anon" || role === "service_role") return { ok: false, status: 401, error: "Invalid token" };
  const userClient = createClient(supabaseUrl(), publicKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data?.user) return { ok: false, status: 401, error: "Invalid or expired session" };
  if (data.user.is_anonymous) return { ok: false, status: 403, error: "Directors only" };
  const { data: isDir, error: rpcErr } = await userClient.rpc("is_director");
  if (rpcErr) {
    console.error("is_director check failed", rpcErr.message);
    return { ok: false, status: 403, error: "Could not verify director access" };
  }
  if (isDir !== true) return { ok: false, status: 403, error: "Directors only" };
  return { ok: true, kind: "director", userId: data.user.id };
}

// deno-lint-ignore no-explicit-any
let model: any = null;
export async function embed(text: string): Promise<number[]> {
  if (!model) {
    // @ts-ignore Supabase.ai is provided by the Edge Runtime
    model = new Supabase.ai.Session("gte-small");
  }
  const input = text.length > 2000 ? text.slice(0, 2000) : text;
  const out = await model.run(input, { mean_pool: true, normalize: true });
  const arr = Array.from(out as ArrayLike<number>);
  if (arr.length !== 384) throw new Error("Unexpected embedding dimension " + arr.length);
  return arr;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SearchRow {
  chunk_id: string;
  source_id: string;
  title: string;
  source_type: string;
  trust_level: string;
  source_url: string | null;
  notion_url: string | null;
  notion_database: string | null;
  author: string | null;
  captured_at: string | null;
  topics: string[] | null;
  year: number | null;
  currency: string;
  heading: string | null;
  content: string;
  similarity: number;
}

export interface SearchOptions {
  match_count?: number;
  include_braindumps?: boolean;
  filter_currency?: string | null;
  filter_topic?: string | null;
}

/** Hybrid search: embeds the query with gte-small and calls match_second_brain_chunks with query_text for keyword + vector fusion. */
export async function hybridSearch(client: SupabaseClient, query: string, opts: SearchOptions = {}) {
  const embedding = await embed(query);
  const match_count = Math.min(Math.max(Number(opts.match_count ?? 8) || 8, 1), 50);
  const { data, error } = await client.rpc("match_second_brain_chunks", {
    query_embedding: JSON.stringify(embedding),
    match_count,
    filter_currency: opts.filter_currency === undefined ? null : opts.filter_currency,
    filter_topic: opts.filter_topic ?? null,
    query_text: query,
    include_braindumps: opts.include_braindumps ?? true,
  });
  if (error) throw new Error("match_second_brain_chunks failed: " + error.message);
  const rows = (data ?? []) as SearchRow[];
  return rows.map((r, i) => ({
    rank: i + 1,
    ...r,
    hybrid_score: r.similarity,
    unverified: r.trust_level === "braindump",
  }));
}

export interface IngestSource {
  source_type: string;
  external_id?: string | null;
  notion_page_id?: string | null;
  notion_database?: string | null;
  title: string;
  source_url?: string | null;
  trust_level?: string | null;
  year?: number | string | null;
  year_label?: string | null;
  currency?: string | null;
  author?: string | null;
  captured_at?: string | null;
  topics?: string[] | null;
  metadata?: Record<string, unknown> | null;
}
export interface IngestChunk {
  content: string;
  heading?: string | null;
  chunk_index?: number | null;
  metadata?: Record<string, unknown> | null;
}

const SOURCE_TYPES = ["notion", "slack", "drive", "repo"];
const TRUST_LEVELS = ["verified", "braindump", "reviewed"];
const CURRENCIES = ["Current", "Outdated", "Unknown"];

function normNotionId(v: string | null | undefined): string | null {
  if (!v) return null;
  const hex = v.replace(/-/g, "").toLowerCase();
  const m = hex.match(/[0-9a-f]{32}/);
  return m ? m[0] : v;
}

function parseYear(y: number | string | null | undefined): number | null {
  if (y === null || y === undefined || y === "") return null;
  if (typeof y === "number") return Number.isInteger(y) ? y : null;
  const m = String(y).match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}

export interface IngestOptions {
  /** append: keep existing chunks for this source and upsert the given chunk_index values (for large sources split across calls). Default replace. */
  mode?: "replace" | "append";
}

export async function ingestSource(db: SupabaseClient, source: IngestSource, chunks: IngestChunk[], opts: IngestOptions = {}) {
  if (!source || typeof source !== "object") throw new HttpError(400, "source is required");
  if (!SOURCE_TYPES.includes(source.source_type)) throw new HttpError(400, "source_type must be one of " + SOURCE_TYPES.join(", "));
  if (!source.title || typeof source.title !== "string") throw new HttpError(400, "source.title is required");
  const trust = source.trust_level ?? "verified";
  if (!TRUST_LEVELS.includes(trust)) throw new HttpError(400, "trust_level must be one of " + TRUST_LEVELS.join(", "));
  const currency = source.currency ?? "Current";
  if (!CURRENCIES.includes(currency)) throw new HttpError(400, "currency must be one of " + CURRENCIES.join(", "));
  const notionId = normNotionId(source.notion_page_id ?? null);
  const externalId = (source.external_id ?? notionId ?? null) as string | null;
  if (!notionId && !externalId) throw new HttpError(400, "source needs notion_page_id or external_id");
  if (!Array.isArray(chunks) || chunks.length === 0) throw new HttpError(400, "chunks must be a non-empty array");
  if (chunks.length > 200) throw new HttpError(400, "too many chunks (max 200)");
  for (const c of chunks) {
    if (!c || typeof c.content !== "string" || !c.content.trim()) throw new HttpError(400, "each chunk needs non-empty content");
    if (opts.mode === "append" && !Number.isInteger(c.chunk_index)) throw new HttpError(400, "append mode needs chunk_index on every chunk");
  }
  if (opts.mode !== undefined && opts.mode !== "replace" && opts.mode !== "append") throw new HttpError(400, "mode must be replace or append");

  // Locate existing source: by notion_page_id first, then by (source_type, external_id).
  let existing: { id: string } | null = null;
  if (notionId) {
    const { data, error } = await db.from("second_brain_sources").select("id").eq("notion_page_id", notionId).maybeSingle();
    if (error) throw new Error("lookup failed: " + error.message);
    existing = data;
  }
  if (!existing && externalId) {
    const { data, error } = await db.from("second_brain_sources").select("id").eq("source_type", source.source_type).eq("external_id", externalId).maybeSingle();
    if (error) throw new Error("lookup failed: " + error.message);
    existing = data;
  }

  const topics = Array.isArray(source.topics)
    ? source.topics.filter((t) => typeof t === "string")
    : Array.isArray((source.metadata as any)?.topics)
    ? ((source.metadata as any).topics as unknown[]).filter((t) => typeof t === "string") as string[]
    : undefined;

  const row: Record<string, unknown> = {
    notion_page_id: notionId,
    external_id: externalId,
    source_type: source.source_type,
    trust_level: trust,
    title: source.title.trim(),
    source_url: source.source_url ?? null,
    notion_url: source.source_type === "notion" ? (source.source_url ?? (notionId ? "https://app.notion.com/p/" + notionId : null)) : null,
    notion_database: source.notion_database ?? ((source.metadata as any)?.notion_database ?? null),
    year: parseYear(source.year ?? source.year_label ?? null),
    currency,
    author: source.author ?? null,
    captured_at: source.captured_at ?? null,
    content_hash: await sha256Hex(chunks.map((c) => (c.heading ?? "") + "\n" + c.content).join("\n---\n")),
    last_synced_at: new Date().toISOString(),
  };
  if (topics !== undefined) row.topics = topics;

  let sourceId: string;
  let action: "inserted" | "updated";
  if (existing) {
    const { error } = await db.from("second_brain_sources").update(row).eq("id", existing.id);
    if (error) throw new Error("source update failed: " + error.message);
    sourceId = existing.id;
    action = "updated";
  } else {
    const { data, error } = await db.from("second_brain_sources").insert(row).select("id").single();
    if (error) throw new Error("source insert failed: " + error.message);
    sourceId = data.id;
    action = "inserted";
  }

  // Embed first, so a model failure never leaves the source without chunks.
  const embedded = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const text = ((c.heading ? c.heading + "\n" : "") + c.content).trim();
    const vec = await embed(text);
    embedded.push({
      source_id: sourceId,
      chunk_index: Number.isInteger(c.chunk_index) ? (c.chunk_index as number) : i,
      heading: c.heading ?? null,
      content: c.content.trim(),
      embedding: JSON.stringify(vec),
    });
  }

  if (opts.mode === "append") {
    const { error: upErr } = await db.from("second_brain_chunks").upsert(embedded, { onConflict: "source_id,chunk_index" });
    if (upErr) throw new Error("chunk append failed: " + upErr.message);
  } else {
    const { error: delErr } = await db.from("second_brain_chunks").delete().eq("source_id", sourceId);
    if (delErr) throw new Error("chunk replace failed: " + delErr.message);
    const { error: insErr } = await db.from("second_brain_chunks").insert(embedded);
    if (insErr) throw new Error("chunk insert failed: " + insErr.message);
  }
  const { count } = await db.from("second_brain_chunks").select("id", { count: "exact", head: true }).eq("source_id", sourceId);

  return { source_id: sourceId, action, chunks: embedded.length, total_chunks: count ?? embedded.length, mode: opts.mode ?? "replace", trust_level: trust, currency };
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
