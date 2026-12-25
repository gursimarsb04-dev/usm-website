import { parseTerm } from "../usm-metrics/sheets.ts";
import { type Dataset, DATASETS, SYNC_KEY } from "../_shared/records.ts";
import { adminClient } from "./brain.ts";
import type { SourceMapEntry } from "./memory.ts";
import { redactPII } from "./pii.ts";
import { SITE_ORIGIN } from "./prompt.ts";
import { truncate } from "./text.ts";

type Input = Record<string, unknown>;
export type Evidence = Omit<SourceMapEntry, "index">;
export const RECORD_TOOLS = [
  {
    name: "query_records",
    description: "Read Notion records. Common fields: title, status, currency (freshness), year, last_edited. " +
      JSON.stringify(DATASETS) + ". Use short distinctive search text across properties and body. Filters are AND. " +
      "Dates use YYYY-MM-DD. Avoid inferring a semester from dates. For totals use count or sum, never count a list.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["dataset", "operation"],
      properties: {
        dataset: { type: "string", enum: Object.keys(DATASETS) },
        operation: { type: "string", enum: ["list", "count", "sum"] },
        search: { type: "string" },
        filters: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["field", "op", "value"],
            properties: {
              field: { type: "string" },
              op: { type: "string", enum: ["eq", "gte", "lte", "gt", "lt", "contains"] },
              value: { type: "string" },
            },
          },
        },
        sort: { type: "string" },
        descending: { type: "boolean" },
        sum_field: { type: "string", enum: ["attendance", "members", "amount", "participants"] },
      },
    },
  },
  {
    name: "get_metric",
    description:
      "Approved USM snapshots. Omit key to discover metrics. Keys include students_reached (term attendance), events_this_term, active_chapters, grants_by_stage, grant_dollars_awarded, grant_deadlines_30d. Optional exact period e.g. spring-2026.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { key: { type: "string" }, period: { type: "string" } },
    },
  },
  {
    name: "search_docs",
    description: "Hybrid search of Second Brain documents. Use for policy, how-to and supporting evidence.",
    input_schema: { type: "object", additionalProperties: false, required: ["query"], properties: { query: { type: "string" } } },
  },
];

export function routeEvidence(question: string) {
  const text = question.toLowerCase();
  if (/\b(photos?|images?|pictures?|drive|folder|spreadsheet)\b/.test(text)) return "search_drive";
  if (/\b(how (do|can|should) (i|we)|how to|policy|sop|guidelines?)\b/.test(text)) return "search_docs";
  if (
    /\b(active (chapters|ssas)|metric|dollars awarded|grants? by stage|students reached)\b/.test(text) ||
    (/\b(spring|fall|winter|summer|term|semester)\b/.test(text) && /attendance|how many events|attended/.test(text))
  ) return "get_metric";
  if (
    /\b(how many|how much|number|count|sum|total|attendance|attended|attendees|participants|status|active|deadline|due|when|dates?|decide[ds]?|decisions?|chapters?|ssas?|tasks?|funders?|partners?|grants?|meetings?|events?|retreat|latest|next|last|upcoming)\b|\d/
      .test(text)
  ) return "query_records";
  return "search_docs";
}

const common = ["title", "status", "currency", "year", "last_edited"];
const ops = ["eq", "gte", "lte", "gt", "lt", "contains"];
const literal = (v: string) => "%" + v.replace(/[\\%_*]/g, " ").trim() + "%";

export function recordPlan(input: Input) {
  const dataset = String(input.dataset) as Dataset;
  if (!Object.hasOwn(DATASETS, dataset)) throw new Error("Unknown dataset");
  const fields = [...common, ...DATASETS[dataset]];
  const operation = String(input.operation);
  const sum = String(input.sum_field ?? "");
  const sort = String(input.sort ?? "last_edited");
  if (!fields.includes(sort) || !["count", "list", "sum"].includes(operation)) throw new Error("Invalid sort or operation");
  if (operation === "sum" && (!fields.includes(sum) || !["attendance", "amount", "members", "participants"].includes(sum))) {
    throw new Error("Invalid sum field");
  }
  const filters = (input.filters ?? []) as { field: string; op: string; value: string }[];
  if (
    !Array.isArray(filters) || filters.length > 8 ||
    filters.some((f) =>
      !fields.includes(f.field) || !ops.includes(f.op) || typeof f.value !== "string" || !f.value.trim() || f.value.length > 150
    )
  ) throw new Error("Invalid filters");
  const search = String(input.search ?? "").trim();
  if (
    search.length > 150 || (search && literal(search) === "%%") ||
    filters.some((f) => f.op === "contains" && literal(f.value) === "%%")
  ) throw new Error("Invalid search");
  return { dataset, operation, sum, search, filters, sort, descending: input.descending ?? sort === "last_edited" };
}

type Row = Record<string, string | number | null> & {
  title: string;
  notion_page_id: string;
  notion_url: string;
  last_edited: string;
};

export function recordEvidence(plan: ReturnType<typeof recordPlan>, rows: Row[], count: number): Evidence[] {
  const { dataset, operation, filters, search, sum } = plan;
  if (operation !== "list") {
    if (rows.length !== count || !count) throw new Error("No complete matching set. Narrow filters or confirm with a director.");
    if (operation === "sum" && rows.some((r) => r[sum] == null)) throw new Error("Missing values. No total available.");
    const value = operation === "count" ? count : rows.reduce((total, r) => total + Math.round(Number(r[sum]) * 100), 0) / 100;
    const title = dataset + " " + (operation === "sum" ? "sum of " + sum : "count");
    return [{
      kind: "record",
      title,
      url: null,
      currency: rows.every((r) => r.currency === "Current") ? "Current" : "Unknown",
      snippet: JSON.stringify({ value, search, filters, rows: count, sample: rows.slice(0, 5).map((r) => r.title) }),
      records: rows.map((r) => ({
        id: r.notion_page_id,
        edited: r.last_edited,
        value: operation === "sum" ? Number(r[sum]) : 1,
      })),
    }];
  }
  return rows.map(({ title, notion_url, search_text, props: _props, ...fields }) => {
    const text = String(search_text ?? "");
    const start = Math.max(0, text.toLowerCase().indexOf(search.toLowerCase()) - 180);
    return {
      kind: "record",
      title: dataset + ": " + title,
      url: notion_url,
      currency: String(fields.currency ?? "Unknown"),
      snippet: redactPII(JSON.stringify(fields) + "\n" + truncate(text.slice(start), 900)).text,
    };
  });
}

export function listNotice(shown: number, count: number, ready: boolean, skipped: number) {
  const notes = [];
  if (!ready) notes.push("Backfill not ready. Results are partial and missing rows do not imply zero.");
  if (skipped) notes.push(skipped + (skipped === 1 ? " page skipped" : " pages skipped") + " during sync. Results may be incomplete.");
  if (count > shown) notes.push("List truncated, showing " + shown + " of " + count + " matching records. Narrow your filters.");
  return notes.join(" ");
}

export async function queryRecords(input: Input) {
  const plan = recordPlan(input);
  const { dataset, sort, operation, filters, search, sum } = plan;
  const db = adminClient();
  const aggregate = operation !== "list";
  const { data: state } = await db.from("automation_state").select("value").eq("key", SYNC_KEY).maybeSingle();
  const ready = Boolean(state?.value?.["ready:" + dataset]);
  const skipped = Number(state?.value?.["incomplete:" + dataset] ?? 0);
  if (aggregate && !ready) throw new Error("Mirror backfill incomplete. Do not report totals.");
  const columns = aggregate ? "notion_page_id,last_edited,title,currency" + (operation === "sum" ? "," + sum : "") : "*";
  let q = db.from("brain_" + dataset).select(columns, { count: "exact" });
  if (search) q = q.ilike("search_text", literal(search));
  for (const { field, op, value } of filters) {
    if (field === "status" && op === "eq") {
      if (/[%*]/.test(value)) throw new Error("Wildcards are not allowed for exact status matches.");
      q = q.ilike(field, value.replace(/[\\_]/g, "\\$&"));
      continue;
    }
    q = op === "contains" ? q.ilike(field, literal(value)) : q.filter(field, op, value);
  }
  const { data, error, count } = await q.order(sort, { ascending: !plan.descending, nullsFirst: false }).order("notion_page_id")
    .limit(aggregate ? 1000 : 12);
  if (error || count === null) throw new Error("Record lookup failed. Check field types.");
  const results = recordEvidence(plan, data as unknown as Row[], count);
  const notice = listNotice(aggregate ? count : results.length, count, ready, skipped);
  if (aggregate && skipped) {
    results[0].coverageNote = notice;
    results[0].currency = "Unknown";
  }
  return { results, notice };
}

const USM = "00000000-0000-4000-8000-000000000001";
export async function getMetric(input: Input, isDirector = false): Promise<Evidence[]> {
  const db = adminClient();
  let defs = db.from("metric_definitions").select("key,label,unit,freshness_hours,description,audience").eq("org_id", USM).eq(
    "status",
    "approved",
  );
  // The Slack service client bypasses RLS. Match migration 032 for both
  // discovery and direct snapshot lookups before reading any values.
  if (!isDirector) defs = defs.in("audience", ["ssa", "volunteer", "public"]);
  if (input.key) defs = defs.eq("key", String(input.key));
  const { data, error } = await defs;
  if (error || !data?.length) throw new Error("No matching approved metric");
  if (!input.key) return data.map((d) => ({ title: d.key, kind: "metric", audience: d.audience, url: null, snippet: d.description ?? d.label }));
  const d = data[0];
  let q = db.from("metric_snapshots").select("id,period,value,dims,computed_at,source_ref").eq("org_id", USM).eq(
    "metric_key",
    d.key,
  );
  if (input.period) q = q.eq("period", parseTerm(input.period) ?? String(input.period));
  const result = await q.order("computed_at", { ascending: false }).order("period", { ascending: false }).limit(40);
  if (result.error) throw new Error("Snapshot lookup failed");
  return result.data.map((s) => ({
    kind: "metric",
    audience: d.audience,
    title: d.key + " / " + s.period + " #" + s.id,
    url: null,
    currency: Date.parse(s.computed_at) + d.freshness_hours * 3600000 < Date.now() ? "Outdated" : "Current",
    snippet: redactPII(JSON.stringify({ ...s, unit: d.unit, label: d.label })).text,
  }));
}

// Published articles are independent evidence. A current site figure can differ
// from Notion, even when the website has not been ingested as a text chunk.
export async function publishedEvidence(keyword: string): Promise<Evidence[]> {
  const { data, error } = await adminClient().from("blog_posts").select("title,slug,published_at,excerpt,markdown")
    .eq("status", "published").eq("is_current", true).ilike("title", literal(keyword))
    .lte("published_at", new Date().toISOString()).limit(4);
  if (error) throw new Error("Could not check published articles");
  return data.map((r) => ({
    kind: "record",
    title: "Website: " + r.title,
    url: SITE_ORIGIN + "/news/" + r.slug,
    currency: "Current",
    snippet: redactPII("Published " + r.published_at + "\n" + (r.excerpt ?? "") + "\n" + (r.markdown ?? "").slice(0, 900)).text,
  }));
}

export function asksAbout13HacksAttendance(question: string) {
  return /13\s*hacks/i.test(question) && /\b(?:attendance|attend(?:ed|ing)?|attendees?|participants?|turnout|people\s+(?:came|showed up))\b/i.test(question) &&
    !/\b20(?!26)\d\d\b/.test(question);
}

// A published event recap and a reusable asset can describe the same event
// differently. Preserve the labels: "participants" need not mean "attendees".
export function attendanceConflict(question: string, entries: SourceMapEntry[]) {
  if (!asksAbout13HacksAttendance(question)) return null;
  const site = entries.find((e) =>
    e.title.startsWith("Website:") && /13hacks/i.test(e.title) &&
    /2026/.test(e.snippet) && /\d+ attendees/i.test(e.snippet)
  );
  const asset = entries.find((e) =>
    e.title.startsWith("assets:") && /13\s*hacks/i.test(e.title + " " + e.snippet) &&
    !/\b20(?!26)\d\d\b/.test(e.title) &&
    /2026/.test(e.title + " " + e.snippet) && /\d+ participants|"participants":\d+/i.test(e.snippet)
  );
  if (!site || !asset) return null;
  const attendees = site.snippet.match(/(\d+) attendees/i)?.[1];
  const participants = asset.snippet.match(/(\d+) participants/i)?.[1] ?? asset.snippet.match(/"participants":(\d+)/)?.[1];
  const published = site.snippet.match(/Published (\d{4}-\d\d-\d\d)/)?.[1];
  const edited = asset.snippet.match(/"last_edited":"(\d{4}-\d\d-\d\d)/)?.[1];
  if (!attendees || !participants || attendees === participants || !published || !edited) return null;
  return {
    body: "The 13Hacks figures conflict. The site reports " + attendees + " attendees (published " + published + ") [" +
      site.index +
      "]. Reusable Assets lists " + participants + " participants (edited " + edited + ") [" + asset.index +
      "]. [Director to confirm: final attendance and who each count includes]",
    ids: [site.index, asset.index],
  };
}
