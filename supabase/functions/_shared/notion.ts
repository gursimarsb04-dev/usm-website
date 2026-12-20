// Minimal Notion REST client for the grants sync and for "Sync to Notion" in Slack.
// Uses NOTION_API_KEY. Reads the Grants data source and Funder titles; writes only Stage, Status and Deadline.
// Never reads or writes Owner. Never touches Notes.
import { dashless, type GrantStage, isGrantStage, type NotionGrantInput, STAGE_TO_NOTION_STAGE, STAGE_TO_NOTION_STATUS } from "./grants.ts";

export const GRANTS_DATA_SOURCE_ID = "438ba3cd3947818497ac000bb112dd76";
const NOTION_VERSION = "2025-09-03";
const API = "https://api.notion.com/v1";

export function notionKey(): string | null {
  const k = (Deno.env.get("NOTION_API_KEY") ?? "").trim();
  return k || null;
}

export class NotionError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// deno-lint-ignore no-explicit-any
async function notion(method: string, path: string, body?: unknown, attempt = 0): Promise<any> {
  const key = notionKey();
  if (!key) throw new NotionError(503, "no_key", "NOTION_API_KEY not configured");
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: "Bearer " + key,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429 && attempt < 3) {
    const wait = Math.min(5, Number(res.headers.get("retry-after") ?? "1")) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return notion(method, path, body, attempt + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new NotionError(res.status, String(data?.code ?? "http_" + res.status), String(data?.message ?? res.statusText));
  return data;
}

// deno-lint-ignore no-explicit-any
type Prop = Record<string, any>;

// deno-lint-ignore no-explicit-any
const plain = (arr: any): string => (Array.isArray(arr) ? arr.map((t) => t?.plain_text ?? "").join("").trim() : "");

export function propText(p: Prop | undefined): string | null {
  if (!p) return null;
  switch (p.type) {
    case "title":
      return plain(p.title) || null;
    case "rich_text":
      return plain(p.rich_text) || null;
    case "select":
      return p.select?.name ?? null;
    case "status":
      return p.status?.name ?? null;
    case "url":
      return p.url ?? null;
    case "number":
      return p.number === null || p.number === undefined ? null : String(p.number);
    default:
      return null;
  }
}

/** Every page of the Grants data source (100 per request, following next_cursor). */
// deno-lint-ignore no-explicit-any
export async function queryGrantPages(dataSourceId = GRANTS_DATA_SOURCE_ID): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const pages: any[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const r = await notion("POST", `/data_sources/${dataSourceId}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    pages.push(...(r.results ?? []).filter((p: Prop) => p.object === "page" && !p.in_trash && !p.archived));
    if (!r.has_more || !r.next_cursor) break;
    cursor = r.next_cursor;
  }
  return pages;
}

/** Title (and first URL-type property) of a related page, e.g. a Funders & Partners row. */
export async function fetchPageSummary(pageId: string): Promise<{ title: string | null; url: string | null }> {
  const p = await notion("GET", `/pages/${pageId}`);
  let title: string | null = null;
  let url: string | null = null;
  for (const prop of Object.values(p.properties ?? {}) as Prop[]) {
    if (prop.type === "title" && !title) title = plain(prop.title) || null;
    if (prop.type === "url" && !url && prop.url) url = prop.url;
  }
  return { title, url };
}

/** Reads one Grants page into plain values. The Owner property is deliberately not read. */
export function readGrantPage(page: Prop, funders: Array<{ title: string | null; url: string | null }>): NotionGrantInput {
  const props = (page.properties ?? {}) as Record<string, Prop>;
  const amount = props["Amount"]?.number;
  return {
    page_id: String(page.id),
    url: page.url ?? null,
    title: propText(props["Grant"]) ?? "",
    funder_titles: funders.map((f) => f.title ?? "").filter(Boolean),
    funder_url: funders.find((f) => f.url)?.url ?? null,
    amount: typeof amount === "number" ? amount : null,
    amount_note: propText(props["Amount note"]),
    deadline_start: props["Deadline"]?.date?.start ?? null,
    stage_label: propText(props["Stage"]),
    status: propText(props["Status"]),
    currency: propText(props["Currency"]),
    year: propText(props["Year"]),
    kind: propText(props["Kind"]),
    program: propText(props["Program"]),
    notes: propText(props["Notes"]),
    requirements: propText(props["Requirements"]),
    source_doc: propText(props["Source doc"]),
  };
}

export function funderIds(page: Prop): string[] {
  const rel = page.properties?.["Funder"]?.relation;
  return Array.isArray(rel) ? rel.map((r: Prop) => String(r.id)).filter(Boolean) : [];
}

/** The properties Sync to Notion writes: Stage, the matching Status, and Deadline only if set. */
export function notionPushProperties(g: { stage: string; deadline: string | null }): Record<string, unknown> {
  if (!isGrantStage(g.stage)) throw new Error("invalid stage: " + g.stage);
  const stage = g.stage as GrantStage;
  const props: Record<string, unknown> = {
    Stage: { select: { name: STAGE_TO_NOTION_STAGE[stage] } },
    Status: { select: { name: STAGE_TO_NOTION_STATUS[stage] } },
  };
  const d = String(g.deadline ?? "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) props.Deadline = { date: { start: d } };
  return props;
}

/** Push a grant's stage/status (and deadline, if set) back to its Notion page. Notes and Owner are untouched. */
export async function pushGrantToNotion(grant: { notion_page_id?: string | null; stage: string; deadline: string | null }): Promise<
  { ok: true; pushed: string[] } | { ok: false; error: string }
> {
  if (!grant.notion_page_id) return { ok: false, error: "This grant is not linked to a Notion page." };
  if (!notionKey()) return { ok: false, error: "NOTION_API_KEY is not configured." };
  try {
    const properties = notionPushProperties(grant);
    await notion("PATCH", `/pages/${dashless(grant.notion_page_id)}`, { properties });
    return { ok: true, pushed: Object.keys(properties) };
  } catch (e) {
    const err = e as NotionError;
    return { ok: false, error: err.code ? `${err.code}: ${err.message}` : String(e) };
  }
}
