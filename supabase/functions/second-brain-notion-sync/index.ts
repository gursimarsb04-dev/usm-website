// second-brain-notion-sync: keeps the Second Brain search index in step with Notion.
//
// Called every 5 minutes by pg_cron through public.invoke_automation() (migration 029), header x-cron-secret.
// For each Second Brain data source it reads pages edited since the last run (per-source watermark in
// automation_state), turns properties + page body into text chunks, and hands them to second-brain-ingest,
// which embeds and upserts them. A run stops at MAX_PAGES or the time budget and the next run continues.
// Read-only on Notion. Never touches Google Drive.
import { createClient } from "npm:@supabase/supabase-js@2.49.8";

import { LABELS, SYNC_KEY } from "../_shared/records.ts";
import { fullScanDue, scanQuery, syncBatch, trackSkipped } from "./checkpoint.ts";
import { clean, safeProperties, typedFields } from "./records.ts";

const NOTION_VERSION = "2025-09-03";
const API = "https://api.notion.com/v1";
const MAX_PAGES = 30;
const BUDGET_MS = 110_000;
const CHUNK_CHARS = 1200;
const MAX_TEXT = 16_000;

/** Data sources under "USM Second Brain". label = notion_database shown in search results. */
const DATA_SOURCES: { id: string; label: string }[] = [
  { id: "438ba3cd-3947-8184-97ac-000bb112dd76", label: "Grants" },
  { id: "438ba3cd-3947-819a-8981-000b7668497f", label: "Funders & Partners" },
  { id: "438ba3cd-3947-8103-9db1-000b20b3a7ae", label: "Chapters (SSAs)" },
  { id: "438ba3cd-3947-8162-8683-000b06c10e81", label: "Events" },
  { id: "438ba3cd-3947-81e8-a044-000be1beb414", label: "Tasks" },
  { id: "438ba3cd-3947-81bf-9023-000bc23ee892", label: "Meetings & Decisions" },
  { id: "438ba3cd-3947-81d6-becf-000b6619b1b7", label: "Marketing & Campaigns" },
  { id: "438ba3cd-3947-8178-a144-000bfc0d535e", label: "Docs Library" },
  { id: "438ba3cd-3947-811d-bdc1-000b2f36ef03", label: "Reusable Assets" },
  { id: "438ba3cd-3947-81d9-ba83-000b201a8cf7", label: "SOP Library" },
  { id: "43bba3cd-3947-8148-a0b2-000bfac0eaa4", label: "Team Directory (Humans & AI)" },
  { id: "43bba3cd-3947-816d-9f21-000b2b9dac06", label: "Content Calendar & Library" },
  { id: "438ba3cd-3947-81ac-b2ac-000b9ca1c6b0", label: "Hook Bank" },
];

/** Stand-alone pages (not database rows). */
const PAGES: { id: string; label: string }[] = [
  { id: "438ba3cd39478158b2fbfcce30c6fa2e", label: "Hub" },
  { id: "438ba3cd3947817c8ed5ce52b402891b", label: "Hub" }, // Content Strategy
  { id: "43bba3cd3947812fbb78c7907f75e7c6", label: "Hub" }, // Second Brain Rules
  { id: "438ba3cd3947811eb533d128ea0b9320", label: "Hub" }, // AI instructions
  { id: "438ba3cd3947818ea11edb9e8ebcf977", label: "Hub" }, // Case Study Log
  { id: "438ba3cd3947818da79ddd8b52c205ee", label: "Hub" }, // 13Hacks 4-week calendar
  { id: "43bba3cd39478137b76cfdddabb41db7", label: "Hub" }, // Branding Guide
];

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// deno-lint-ignore no-explicit-any
async function notion(method: string, path: string, body?: unknown, attempt = 0): Promise<any> {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: "Bearer " + env("NOTION_API_KEY"), "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429 && attempt < 3) {
    await new Promise((r) => setTimeout(r, Math.min(5, Number(res.headers.get("retry-after") ?? "1")) * 1000));
    return notion(method, path, body, attempt + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`notion ${res.status} ${data?.code ?? ""}: ${data?.message ?? res.statusText}`);
  return data;
}

// deno-lint-ignore no-explicit-any
const rt = (arr: any): string => (Array.isArray(arr) ? arr.map((t) => t?.plain_text ?? "").join("") : "");

// deno-lint-ignore no-explicit-any
function propValue(p: any): string {
  if (!p) return "";
  switch (p.type) {
    case "title": return rt(p.title);
    case "rich_text": return rt(p.rich_text);
    case "select": return p.select?.name ?? "";
    case "status": return p.status?.name ?? "";
    // deno-lint-ignore no-explicit-any
    case "multi_select": return (p.multi_select ?? []).map((o: any) => o.name).join(", ");
    case "date": return p.date ? (p.date.end ? `${p.date.start} to ${p.date.end}` : p.date.start) : "";
    case "number": return p.number == null ? "" : String(p.number);
    case "checkbox": return p.checkbox ? "Yes" : "";
    case "url": return p.url ?? "";
    case "email": return ""; // never index emails
    case "phone_number": return ""; // never index phone numbers
    // deno-lint-ignore no-explicit-any
    case "people": return (p.people ?? []).map((u: any) => u?.name ?? "").filter(Boolean).join(", ");
    case "formula": {
      const f = p.formula ?? {};
      return f.type === "string" ? f.string ?? "" : f.type === "number" && f.number != null ? String(f.number) : "";
    }
    default: return "";
  }
}

// deno-lint-ignore no-explicit-any
function titleOf(page: any): string {
  // deno-lint-ignore no-explicit-any
  const t = Object.values(page.properties ?? {}).find((p: any) => p?.type === "title");
  return (t ? propValue(t) : "").trim() || "Untitled";
}

const TEXT_BLOCKS = ["paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item", "numbered_list_item", "to_do", "toggle", "quote", "callout"];
const CONTAINER_BLOCKS = ["toggle", "callout", "bulleted_list_item", "numbered_list_item", "column_list", "column", "table", "quote", "synced_block"];

async function blockText(id: string, depth = 0, out: string[] = [], deadline = Date.now() + 20_000): Promise<string[]> {
  let cursor: string | undefined;
  do {
    if (Date.now() > deadline || out.join("\n").length > MAX_TEXT) return out;
    const data = await notion("GET", `/blocks/${id}/children?page_size=100${cursor ? "&start_cursor=" + cursor : ""}`);
    for (const b of data.results ?? []) {
      const t = b.type;
      if (TEXT_BLOCKS.includes(t)) {
        const text = rt(b[t]?.rich_text).trim();
        if (text) out.push(t.startsWith("heading") ? `## ${text}` : t.endsWith("list_item") || t === "to_do" ? `- ${text}` : text);
      } else if (t === "table_row") {
        // deno-lint-ignore no-explicit-any
        out.push((b.table_row?.cells ?? []).map((c: any) => rt(c).trim()).join(" | "));
      } else if (t === "child_page") {
        out.push(`(Sub-page: ${b.child_page?.title ?? ""})`);
      } else if (t === "child_database") {
        out.push(`(Database: ${b.child_database?.title ?? ""})`);
      }
      if (b.has_children && depth < 3 && CONTAINER_BLOCKS.includes(t)) await blockText(b.id, depth + 1, out, deadline);
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return out;
}

function chunk(text: string, title: string): { heading: string | null; content: string }[] {
  const chunks: { heading: string | null; content: string }[] = [];
  let heading: string | null = null;
  let buf = "";
  const flush = () => {
    const c = buf.trim();
    if (c) chunks.push({ heading, content: `${title}\n${c}` });
    buf = "";
  };
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      flush();
      heading = line.slice(3).trim();
      continue;
    }
    if (buf.length + line.length > CHUNK_CHARS) flush();
    buf += line + "\n";
  }
  flush();
  return chunks.slice(0, 200);
}

// deno-lint-ignore no-explicit-any
async function buildItem(page: any, label: string) {
  const title = clean(titleOf(page));
  const url = clean(page.url) === page.url ? page.url : "https://www.notion.so/" + page.id.replaceAll("-", "");
  const props = safeProperties(page.properties ?? {}, propValue);
  const lines = Object.entries(props).filter(([, v]) => v && v !== title).map(([k, v]) => k + ": " + v);
  const body = await blockText(page.id);
  const text = clean([...lines, ...body].join("\n")).slice(0, MAX_TEXT);
  const chunks = chunk(text || title, title);

  const dataset = LABELS[label];
  if (dataset) {
    const { error } = await db.from("brain_" + dataset).upsert({
      notion_page_id: page.id, notion_url: url, last_edited: page.last_edited_time,
      synced_at: new Date().toISOString(), title, props, search_text: title + "\n" + text,
      ...typedFields(dataset, props),
    }, { onConflict: "notion_page_id" });
    if (error) throw new Error("mirror upsert: " + error.message);
  }

  const currencyRaw = props.Currency ?? "";
  const currency = ["Current", "Outdated", "Unknown"].includes(currencyRaw) ? currencyRaw : "Unknown";
  const status = props.Status ?? "";
  // Unapproved marketing drafts are searchable but labelled unverified, like braindumps.
  const isDraftPost = label === "Content Calendar & Library" && ["Idea", "Draft"].includes(status);
  const year = props.Year || null;
  return {
    source: {
      source_type: "notion",
      notion_page_id: page.id,
      title,
      source_url: url,
      notion_database: label,
      year_label: year,
      currency: label === "Content Calendar & Library" && !currencyRaw ? "Current" : currency,
      trust_level: isDraftPost ? "braindump" : "verified",
      captured_at: page.last_edited_time,
    },
    chunks,
  };
}

async function ingest(items: unknown[]) {
  if (!items.length) return [];
  const res = await fetch(env("SUPABASE_URL") + "/functions/v1/second-brain-ingest", {
    method: "POST",
    headers: { Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`ingest ${res.status}: ${data?.error ?? res.statusText}`);
  return data.results ?? [];
}

async function getState(key: string): Promise<Record<string, string>> {
  const { data, error } = await db.from("automation_state").select("value").eq("key", key).maybeSingle();
  if (error) throw error;
  return (data?.value as Record<string, string>) ?? {};
}
async function setState(key: string, value: Record<string, string>) {
  const { error } = await db.from("automation_state").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}

async function sync() {
  const started = Date.now();
  const state = await getState(SYNC_KEY);
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  const skipped: string[] = [];
  let processed = 0;
  let failures = 0;
  // Use a normal standalone page only when an entirely failed batch is indistinguishable
  // from a service outage. Do not write synthetic documents to the index.
  const healthyControl = async () => {
    const hub = PAGES[0];
    const page = await notion("GET", "/pages/" + hub.id);
    const [result] = await ingest([await buildItem(page, hub.label)]);
    return result?.ok === true;
  };
  // Versioned state backfills existing pages once. Resume the same query by cursor:
  // Notion edit times have minute precision and a page boundary can split a tie.
  for (const ds of DATA_SOURCES) {
    const dataset = LABELS[ds.label];
    const cursorKey = "cursor:" + ds.id;
    const startKey = "start:" + ds.id;
    const readyKey = "ready:" + (dataset ?? ds.id);
    const partialKey = "partial:" + ds.id;
    const full = fullScanDue(state[readyKey]);
    if (!state[cursorKey]) {
      state[startKey] = new Date().toISOString();
      if (full) delete state[ds.id];
      delete state[partialKey];
    }
    const after = state[ds.id];
    try {
      do {
        if (processed >= MAX_PAGES || Date.now() - started > BUDGET_MS - 20000) break;
        const q = await notion("POST", `/data_sources/${ds.id}/query`, {
          ...scanQuery(after),
          page_size: Math.min(5, MAX_PAGES - processed),
          ...(state[cursorKey] ? { start_cursor: state[cursorKey] } : {}),
        });
        const pages = q.results ?? [];
        const batch = await syncBatch(pages, state, page => buildItem(page, ds.label), ingest, healthyControl);
        processed += pages.length;
        counts[ds.label] = (counts[ds.label] ?? 0) + pages.length - batch.failures.length;
        failures += batch.failures.length;
        for (const failure of batch.failures) {
          const action = failure.skipped ? "skipped" : "will retry";
          errors.push(ds.label + " page " + failure.id + ": " + failure.phase + ", attempt " + failure.attempt + ", " + action);
          if (failure.skipped) {
            skipped.push(failure.id);
            state[partialKey] = "true";
          }
        }
        if (dataset) {
          trackSkipped(state, dataset, pages, batch.failures, state[startKey], batch.advance && !after && !q.has_more);
        }
        if (!batch.advance) {
          await setState(SYNC_KEY, state);
          break;
        }
        if (q.has_more) {
          state[cursorKey] = q.next_cursor;
        } else {
          if (dataset && !state[ds.id]) {
            // Missing from one scan is not proof of deletion. Only prune
            // after two clean, nonempty scans miss the same unchanged row.
            const previous = "previous-full:" + dataset;
            if (!state[partialKey] && (pages.length || state[cursorKey])) {
              if (state[previous]) {
                const { error } = await db.from("brain_" + dataset).delete().lt("synced_at", state[previous]);
                if (error) throw error;
              }
              state[previous] = state[startKey];
            }
          }
          if (!after) state[readyKey] = new Date().toISOString();
          state[ds.id] = new Date(Date.parse(state[startKey]) - 60000).toISOString();
          delete state[cursorKey];
          delete state[startKey];
        }
        await setState(SYNC_KEY, state);
      } while (state[cursorKey]);
    } catch (e) {
      const message = (e as Error).message;
      // An expired Notion cursor must not strand this data source indefinitely.
      if (/notion 400 .*cursor/i.test(message)) delete state[cursorKey];
      errors.push(ds.label + ": " + clean(message));
    }
  }

  for (const p of PAGES) {
    if (processed >= MAX_PAGES || Date.now() - started > BUDGET_MS) break;
    try {
      const page = await notion("GET", `/pages/${p.id}`);
      if (state["page:" + p.id] && state["page:" + p.id] >= page.last_edited_time) continue;
      const [result] = await ingest([await buildItem(page, p.label)]);
      if (!result?.ok) throw new Error("chunk ingest failed");
      processed++;
      counts["Pages"] = (counts["Pages"] ?? 0) + 1;
      state["page:" + p.id] = page.last_edited_time;
    } catch (e) {
      errors.push(`page ${p.id}: ${(e as Error).message}`);
    }
  }
  await setState(SYNC_KEY, state);
  return { processed, failures, counts, skipped, errors: errors.slice(0, 20), ms: Date.now() - started };
}

Deno.serve(async (req) => {
  const secret = env("CRON_SECRET");
  if (!secret) return json({ error: "CRON_SECRET not configured" }, 503);
  if (!timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);
  if (!env("NOTION_API_KEY")) return json({ error: "NOTION_API_KEY not configured" }, 503);

  const { data: run } = await db.from("automation_runs").insert({ fn: "second-brain-notion-sync", job: "sync", status: "running" }).select("id").single();
  try {
    const detail = await sync();
    const status = detail.errors.length ? "error" : "ok";
    await db.from("automation_runs").update({ status, detail, error: detail.errors[0] ?? null, finished_at: new Date().toISOString() }).eq("id", run?.id);
    return json({ ok: true, ...detail });
  } catch (e) {
    await db.from("automation_runs").update({ status: "error", error: (e as Error).message, finished_at: new Date().toISOString() }).eq("id", run?.id);
    return json({ error: (e as Error).message }, 500);
  }
});
