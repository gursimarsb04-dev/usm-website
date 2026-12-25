// Claude calls for the Slack bot: query rewriting, card generation, 250-word shortening.
// Structured JSON output via output_config.format (Claude Opus 5.5 rejects forced tool_choice).
import { RECORD_TOOLS, routeEvidence } from "./evidence.ts";
import { estimateCostCents } from "../_shared/agent-budget.ts";
import { redactPII } from "./pii.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import {
  capabilitiesNote,
  CARD_SCHEMA,
  type CardOutput,
  REWRITE_SCHEMA,
  REWRITE_SYSTEM,
  SHORTEN_SCHEMA,
  SHORTEN_SYSTEM,
  SYSTEM_PROMPT,
} from "./prompt.ts";
import type { HistoryMessage } from "./slack.ts";
import { driveTools, executeTool, GRANT_CHECK_TOOL, type KnownSheet, type ToolContext, WEB_SEARCH_TOOL } from "./tools.ts";
import { truncate, wordCount, type Workflow, WORKFLOWS } from "./text.ts";

export const DRAFT_MODEL = Deno.env.get("SECOND_BRAIN_DRAFT_MODEL") ?? "claude-opus-5-5";
export const FAST_MODEL = Deno.env.get("SECOND_BRAIN_FAST_MODEL") ?? "claude-haiku-5-5";
const SUMMARY_MODEL = Deno.env.get("USM_SUMMARY_MODEL") ?? "claude-sonnet-5-5";
export const STANDARD_MODEL = Deno.env.get("SECOND_BRAIN_STANDARD_MODEL") ?? "claude-sonnet-5-5";
type Effort = "low" | "medium" | "high";

// ── Model routing ────────────────────────────────────────────────────────────
// Each question gets the cheapest model that can do it well:
//   simple   -> Haiku   one lookup: a record's status, a date, a list, an SOP's steps
//   standard -> Sonnet  counts, comparisons, reconciling sources, summaries, multi-step lookups
//   complex  -> Opus    writing public or funder copy, website edits, strategy and judgment calls
// Clear cases are decided by rules; the rest by one low-effort Haiku call. A failed router
// falls back to Sonnet, never to Opus. SECOND_BRAIN_MAX_TIER (or a per-request cap) limits the top tier.
export type Tier = "simple" | "standard" | "complex";
const TIERS: Tier[] = ["simple", "standard", "complex"];
export const TIER_MODEL: Record<Tier, string> = { simple: FAST_MODEL, standard: STANDARD_MODEL, complex: DRAFT_MODEL };
export interface ModelChoice {
  tier: Tier;
  model: string;
  reason: string;
  by: "rule" | "router" | "fallback";
}

export function isTier(v: unknown): v is Tier {
  return typeof v === "string" && (TIERS as string[]).includes(v);
}

export function capTier(tier: Tier, max?: Tier | null): Tier {
  if (!max) return tier;
  return TIERS.indexOf(tier) > TIERS.indexOf(max) ? max : tier;
}

const WRITING = /\b(draft|write|rewrite|re-write|compose|caption|captions|letter of inquiry|loi|cover letter|press release|newsletter|blog post|proposal|pitch|tagline|slogan)\b/i;
const SUMMARY = /\b(summarize|summarise|summary|recap|briefing|digest|overview of)\b/i;

/** Deterministic routing for the cases that need no judgment. Null means ask the router. */
export function ruleTier(question: string, workflow: Workflow): { tier: Tier; reason: string } | null {
  if (workflow !== "answer") return { tier: "complex", reason: workflow + " workflow produces copy" };
  if (WRITING.test(question)) return { tier: "complex", reason: "asks for written copy" };
  if (SUMMARY.test(question)) return { tier: "standard", reason: "summary" };
  return null;
}

const ROUTE_SYSTEM = `You route questions for United Sikh Movement's internal assistant to the cheapest model that will answer well. The assistant looks things up in Notion records (events, chapters, grants, funders, meetings, tasks, assets), approved metrics and internal documents, then answers with citations.
Pick one tier:
- simple: one direct lookup with an obvious answer. A single record's status or date, a short list filtered one way, the steps in one SOP, a yes/no about one record. Examples: "When is the George Family Foundation grant due?", "What is the status of the UC Berkeley SSA?", "List upcoming events", "Who owns the retreat budget task?".
- standard: needs counting, totals, comparisons across records or time, reconciling sources that may disagree, several lookups, or careful wording of numbers. Examples: "How many students did we reach in Spring 2026?", "Which chapters have not had an event in 90 days?", "Compare this year's grant pipeline to last year".
- complex: open-ended judgment or strategy, plans, prioritisation with trade-offs, sensitive or public-facing wording, Sikhi content, or anything a director would act on externally. Examples: "Which grants should we prioritise this quarter and why?", "How should we fix our Ad Grants CTR?".
When unsure between two tiers, pick the higher one.`;

const ROUTE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tier", "reason"],
  properties: {
    tier: { type: "string", enum: ["simple", "standard", "complex"] },
    reason: { type: "string" },
  },
} as const;

export async function chooseModel(
  question: string,
  workflow: Workflow,
  opts: { maxTier?: Tier | null; ctx?: ToolContext } = {},
): Promise<ModelChoice> {
  const envMax = Deno.env.get("SECOND_BRAIN_MAX_TIER");
  const max = opts.maxTier ?? (isTier(envMax) ? envMax : null);
  const pick = (tier: Tier, reason: string, by: ModelChoice["by"]): ModelChoice => {
    const t = capTier(tier, max);
    return { tier: t, model: TIER_MODEL[t], reason: t === tier ? reason : reason + " (capped at " + t + ")", by };
  };
  const rule = ruleTier(question, workflow);
  if (rule) return pick(rule.tier, rule.reason, "rule");
  try {
    const out = await callJson<{ tier: string; reason: string }>({
      model: FAST_MODEL, ctx: opts.ctx,
      system: ROUTE_SYSTEM,
      messages: [{ role: "user", content: redactPII(question).text.slice(0, 2000) }],
      schema: ROUTE_SCHEMA,
      maxTokens: 1000,
      effort: "low",
    }, "chooseModel");
    if (isTier(out.tier)) return pick(out.tier, String(out.reason ?? "").slice(0, 200), "router");
  } catch (e) {
    console.warn("model router failed, using standard:", (e as Error).message);
  }
  return pick("standard", "router unavailable", "fallback");
}
const DRAFT_EFFORT = (Deno.env.get("SECOND_BRAIN_DRAFT_EFFORT") ?? "medium") as Effort;

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) {
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY not configured");
    client = new Anthropic({ apiKey, maxRetries: 1, timeout: 110_000 });
  }
  return client;
}

type Msg = { role: "user" | "assistant"; content: string };
interface JsonCall {
  model: string;
  system: string;
  messages: Msg[];
  // deno-lint-ignore no-explicit-any
  schema: Record<string, any>;
  maxTokens: number;
  effort: Effort;
  ctx?: ToolContext;
}

class ModelOutputError extends Error {}

// deno-lint-ignore no-explicit-any
function readText(resp: { content: any[]; stop_reason: string | null }): string {
  if (resp.stop_reason === "refusal") throw new ModelOutputError("model declined (refusal)");
  if (resp.stop_reason === "max_tokens") throw new ModelOutputError("output hit max_tokens");
  return resp.content.filter((b) => b.type === "text").map((b) => b.text as string).join("").trim();
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1)) as T;
    throw new ModelOutputError("model did not return JSON");
  }
}

// Opus handles refusals server-side. Only retry availability failures on
// Haiku, preserving tool schemas and structured output on both paths.
// deno-lint-ignore no-explicit-any
async function requestMessage(params: any, ctx?: ToolContext) {
  const c = anthropic();
  const send = async (model: string) => {
    const args = { ...params, model };
    // Server-side refusal fallback ("default" form) exists for Opus 5.5 and Sonnet 5.5, not Haiku.
    const r = model === "claude-opus-5-5" || model === "claude-sonnet-5-5"
      ? await c.beta.messages.create({ ...args, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
      : await c.messages.create(args);
    if (ctx) ctx.costCents += estimateCostCents(r.model ?? model, r.usage);
    return r;
  };
  try {
    return await send(params.model);
  } catch (e) {
    const unavailable = e instanceof Anthropic.APIConnectionError ||
      (e instanceof Anthropic.APIError && (e.status === 408 || e.status === 429 || (e.status ?? 0) >= 500));
    if (!unavailable || params.model === FAST_MODEL) throw e;
    console.warn(params.model, "unavailable, retrying on", FAST_MODEL);
    return await send(FAST_MODEL);
  }
}

async function callJson<T>(call: JsonCall, label: string): Promise<T> {
  const r = await requestMessage({
    model: call.model, max_tokens: call.maxTokens,
    output_config: { effort: call.effort, format: { type: "json_schema", schema: call.schema } },
    system: call.system, messages: call.messages,
  }, call.ctx);
  console.log(label, "via", r.model ?? call.model);
  return parseJson<T>(readText(r));
}

/** Ensure the history alternates and ends with assistant, then append the final user turn. */
function withFinalUser(history: HistoryMessage[], finalUser: string): Msg[] {
  const msgs: Msg[] = history.map((h) => ({ role: h.role, content: h.content }));
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user") last.content += "\n\n" + finalUser;
  else msgs.push({ role: "user", content: finalUser });
  return msgs;
}

export async function rewriteQuery(
  history: HistoryMessage[],
  latest: string,
  lastWorkflow: Workflow | null,
  ctx?: ToolContext,
): Promise<{ query: string; workflow: Workflow | null }> {
  const transcript = history.slice(-8).map((h) => (h.role === "assistant" ? "Bot: " : "") + truncate(redactPII(h.content).text, 1500)).join("\n\n");
  try {
    const out = await callJson<{ standalone_query: string; workflow: string }>({
      model: FAST_MODEL, ctx,
      system: REWRITE_SYSTEM,
      messages: [{
        role: "user",
        content: "Thread so far:\n" + (transcript || "(none)") + "\n\nPrevious workflow: " + (lastWorkflow ?? "unknown") +
          "\n\nLatest message: " + latest,
      }],
      schema: REWRITE_SCHEMA,
      maxTokens: 2000,
      effort: "low",
    }, "rewriteQuery");
    const q = String(out.standalone_query ?? "").trim();
    const w = WORKFLOWS.includes(out.workflow as Workflow) ? (out.workflow as Workflow) : null;
    return { query: redactPII(q || latest).text, workflow: w };
  } catch {
    return { query: latest, workflow: null };
  }
}

export interface ToolOptions {
  /** Live Google Drive / Sheets tools (needs GOOGLE_SERVICE_ACCOUNT_JSON). */
  drive: boolean;
  /** Anthropic server-side web search (grant discovery). */
  web: boolean;
  /** check_existing_grants (grant discovery). */
  grantCheck: boolean;
  /** Spreadsheets named in the Drive tool descriptions (org_sources). */
  knownSheets?: KnownSheet[];
  ctx: ToolContext;
}

export interface GenerateArgs {
  history: HistoryMessage[];
  question: string;
  pageContext?: string;
  userId: string | null;
  contextText: string;
  websiteCopy: string;
  workflowHint: Workflow;
  historical: boolean;
  /** THREAD SOURCE MEMORY block (exact sources behind earlier replies in this thread). */
  threadMemory?: string;
  /** EXISTING USM GRANTS block (grant discovery only). */
  existingGrants?: string;
  tools?: ToolOptions;
  /** Answer model from chooseModel. Defaults to answerModel(question). */
  model?: string;
}

export interface GeneratedCard {
  card: CardOutput;
  /** Web pages the final answer links to (from web_search results). */
  webSources: { url: string; title: string }[];
}

export function buildUserTurn(args: GenerateArgs, liveToolsUnavailable = false): string {
  const parts: string[] = [];
  if (args.threadMemory) parts.push(args.threadMemory, "");
  parts.push("SECOND BRAIN EXCERPTS (cite by number):", args.contextText);
  if (args.workflowHint === "website") {
    parts.push("", "LIVE WEBSITE COPY (published, current rows from the site database):", args.websiteCopy || "(none found: use [Director to confirm current copy])");
  }
  if (args.existingGrants) parts.push("", "EXISTING USM GRANTS (already in the pipeline: do not recommend these as new):", args.existingGrants);
  const t = args.tools;
  parts.push("", capabilitiesNote({
    drive: Boolean(t?.drive) && !liveToolsUnavailable,
    web: Boolean(t?.web) && !liveToolsUnavailable,
    grantCheck: Boolean(t?.grantCheck) && !liveToolsUnavailable,
  }));
  if (t && !liveToolsUnavailable) {
    const route = routeEvidence(args.question);
    const first = route === "query_records" && !t.ctx.isDirector ? "get_metric" : route;
    if (!t.ctx.isDirector) parts.push("Private record lookup is unavailable. Use permitted metrics and documents.");
    parts.push("Today is " + new Date().toISOString().slice(0, 10) + ". " +
      "For a fresh lookup use " + (first === "search_drive" && !t.drive ? "search_docs" : first) +
      " first unless the requested evidence is already in thread memory or tool results. Use the tools before answering. " +
      "If the question is a lookup, use answer workflow even for grant or event questions.");
  }
  if (t?.ctx.transcript.length) {
    parts.push("", "LIVE TOOL RESULTS ALREADY GATHERED FOR THIS MESSAGE (cite by their SOURCE number):", truncate(t.ctx.transcript.join("\n\n"), 20_000));
  }
  parts.push(
    "",
    "Router hint: this looks like the \"" + args.workflowHint + "\" workflow. Override only if clearly wrong.",
    args.historical ? "The director is asking about history/past status: Outdated records may be discussed, labeled as Outdated." : "Do not present Outdated records as active.",
    "",
    "Latest message" + (args.userId ? " from <@" + args.userId + ">" : "") + ":",
    args.question + (args.pageContext ?? ""),
  );
  return parts.join("\n");
}

export function answerModel(question: string) {
  return /\b(summarize|summarise|summary|recap|briefing)\b/i.test(question) ? SUMMARY_MODEL : DRAFT_MODEL;
}

export async function generateCard(args: GenerateArgs): Promise<GeneratedCard> {
  const model = args.model ?? answerModel(args.question);
  try {
    return await generateCardWith(args, model);
  } catch (e) {
    // A simple question that Haiku could not finish gets one more try on Sonnet.
    if (model !== FAST_MODEL) throw e;
    console.warn("Haiku answer failed, escalating to", STANDARD_MODEL + ":", (e as Error).message);
    return await generateCardWith(args, STANDARD_MODEL);
  }
}

async function generateCardWith(args: GenerateArgs, model: string): Promise<GeneratedCard> {
  const isDraft = args.workflowHint !== "answer";
  const t = args.tools;
  const effort: Effort = isDraft ? DRAFT_EFFORT : "medium";
  if (t) {
    try {
      return await generateWithTools(args, t, effort, true, model);
    } catch (e) {
      // A 400 here most likely means this tool mix will not combine with output_config.format:
      // keep the tools and ask for the JSON in the system prompt instead.
      if (e instanceof Anthropic.BadRequestError) {
        console.error("tool loop rejected (HTTP 400), retrying with JSON-in-text:", e.message);
        try {
          return await generateWithTools(args, t, effort, false, model);
        } catch (e2) {
          console.error("tool loop (JSON-in-text) failed, falling back to single-shot:", (e2 as Error).message);
        }
      } else {
        console.error("tool loop failed, falling back to single-shot:", (e as Error).message);
      }
    }
  }
  const out = await callJson<CardOutput>({
    model, ctx: t?.ctx,
    system: SYSTEM_PROMPT,
    messages: withFinalUser(args.history, buildUserTurn(args, Boolean(t))),
    schema: CARD_SCHEMA,
    maxTokens: 16000,
    effort,
  }, "generateCard");
  return { card: normalizeCard(out, args.workflowHint), webSources: [] };
}

const JSON_IN_TEXT = "\n\nWhen you have finished using tools, your final message must be ONLY one JSON object (no prose, no code fences) that matches this JSON Schema:\n";

/** Max rounds of client tool execution per reply. */
export const MAX_TOOL_ROUNDS = 4;
/** Wall-clock budget for the tool phase; after it, the model is told to answer with what it has. */
const TOOL_BUDGET_MS = Number(Deno.env.get("SECOND_BRAIN_TOOL_BUDGET_MS") ?? 60_000);
const MAX_PAUSE_RESUMES = 3;

const BUDGET_SPENT = "Tool budget for this Slack reply is used up. Do not call more tools: write the final answer now from what you already have, " +
  "and mark anything you could not check as [Director to confirm] (say which sheet/tab you checked).";

/**
 * Bounded Anthropic tool-use loop. The final answer still comes back as CARD_SCHEMA JSON (structured output).
 * Each assistant response is appended unchanged (keeps thinking blocks valid); the tools list never changes
 * between rounds; pause_turn (server-side web search) is resumed without an extra user turn.
 */
async function generateWithTools(
  args: GenerateArgs,
  opts: ToolOptions,
  effort: Effort,
  structured: boolean,
  model: string,
): Promise<GeneratedCard> {
  const ctx = opts.ctx;
  // deno-lint-ignore no-explicit-any
  const tools: any[] = RECORD_TOOLS.filter(t => t.name !== "query_records" || ctx.isDirector);
  if (opts.drive) tools.push(...driveTools(opts.knownSheets ?? []));
  if (opts.grantCheck) tools.push(GRANT_CHECK_TOOL);
  if (opts.web) tools.push(WEB_SEARCH_TOOL);
  const clientTools = new Set(tools.filter((x) => !x.type).map((x) => x.name as string));

  // deno-lint-ignore no-explicit-any
  const messages: any[] = withFinalUser(args.history, buildUserTurn(args));
  const deadline = Date.now() + TOOL_BUDGET_MS;
  const webResults = new Map<string, string>();
  let rounds = 0;
  let resumes = 0;
  const started = Date.now();

  for (let guard = 0; guard < MAX_TOOL_ROUNDS + MAX_PAUSE_RESUMES + 2; guard++) {
    // deno-lint-ignore no-explicit-any
    const params: any = {
      model,
      max_tokens: 16000,
      output_config: structured ? { effort, format: { type: "json_schema", schema: CARD_SCHEMA } } : { effort },
      system: structured ? SYSTEM_PROMPT : SYSTEM_PROMPT + JSON_IN_TEXT + JSON.stringify(CARD_SCHEMA),
      tools: tools.map(t => t.type ? t : { ...t, strict: true }),
      tool_choice: { type: "auto" },
      messages,
    };
    // deno-lint-ignore no-explicit-any
    const resp: any = await requestMessage(params, ctx);
    collectWebResults(resp.content, webResults);

    if (resp.stop_reason === "pause_turn") {
      if (++resumes > MAX_PAUSE_RESUMES) throw new Error("turn still paused after " + MAX_PAUSE_RESUMES + " resumes");
      messages.push({ role: "assistant", content: resp.content });
      continue;
    }
    if (resp.stop_reason === "tool_use") {
      // deno-lint-ignore no-explicit-any
      const uses = resp.content.filter((b: any) => b.type === "tool_use");
      messages.push({ role: "assistant", content: resp.content });
      rounds++;
      if (rounds > MAX_TOOL_ROUNDS + 1) throw new Error("model kept calling tools after the budget nudge");
      const spent = rounds > MAX_TOOL_ROUNDS || Date.now() > deadline;
      const results = await Promise.all(
        // deno-lint-ignore no-explicit-any
        uses.map(async (u: any) => {
          if (spent) return { type: "tool_result", tool_use_id: u.id, content: BUDGET_SPENT, is_error: true };
          if (!clientTools.has(u.name)) return { type: "tool_result", tool_use_id: u.id, content: "Unknown tool " + u.name, is_error: true };
          const r = await executeTool(u.name, (u.input ?? {}) as Record<string, unknown>, ctx);
          ctx.transcript.push(r.content.slice(0, 6000));
          return { type: "tool_result", tool_use_id: u.id, content: r.content, ...(r.isError ? { is_error: true } : {}) };
        }),
      );
      messages.push({ role: "user", content: results });
      console.log("tool round", rounds, uses.map((u: { name: string }) => u.name).join(","), spent ? "(budget spent)" : "");
      continue;
    }
    const out = normalizeCard(parseJson<CardOutput>(readText(resp)), args.workflowHint);
    const webSources = [...webResults].filter(([url]) => out.body.includes(url)).map(([url, title]) => ({ url, title }));
    console.log("generateCard (tools) ok in", Date.now() - started, "ms;", rounds, "tool rounds;", ctx.calls.length, "client calls;", webResults.size, "web results");
    return { card: out, webSources };
  }
  throw new Error("tool loop exceeded its round limit");
}

// deno-lint-ignore no-explicit-any
function collectWebResults(content: any[], into: Map<string, string>) {
  for (const b of content ?? []) {
    if (b?.type !== "web_search_tool_result" || !Array.isArray(b.content)) continue; // error results are objects
    for (const r of b.content) if (r?.url) into.set(String(r.url), String(r.title ?? r.url));
  }
}

function normalizeCard(o: Partial<CardOutput>, hint: Workflow): CardOutput {
  const wc = o.website_change ?? ({} as CardOutput["website_change"]);
  const ad = o.ad_set ?? ({} as CardOutput["ad_set"]);
  const safe = (v: unknown) => redactPII(String(v ?? "")).text.replaceAll("—", "-");
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(safe).filter((s) => s.trim()) : []);
  return {
    workflow: WORKFLOWS.includes(o.workflow as Workflow) ? (o.workflow as Workflow) : hint,
    title: truncate(safe(o.title ?? "").trim() || "USM Second Brain", 140),
    body: safe(o.body ?? "").trim(),
    sources_used: Array.isArray(o.sources_used) ? o.sources_used.map(Number).filter(Number.isInteger) : [],
    needs_director_confirmation: Boolean(o.needs_director_confirmation),
    drive_image_file_id: safe(o.drive_image_file_id ?? "").replace(/[^A-Za-z0-9_-]/g, ""),
    website_change: {
      target_page: safe(wc.target_page ?? ""),
      target_section: safe(wc.target_section ?? ""),
      change_summary: safe(wc.change_summary ?? ""),
      current_copy: safe(wc.current_copy ?? ""),
      proposed_copy: safe(wc.proposed_copy ?? ""),
      review_flags: arr(wc.review_flags),
    },
    ad_set: {
      campaign_theme: safe(ad.campaign_theme ?? ""),
      landing_page: safe(ad.landing_page ?? ""),
      headlines: arr(ad.headlines),
      descriptions: arr(ad.descriptions),
      keywords: arr(ad.keywords),
      negative_keywords: arr(ad.negative_keywords),
    },
  };
}

/** Condense to <= 250 words. Retries once if the model runs long, then hard-trims at a sentence boundary. */
export async function shortenTo250(title: string, content: string): Promise<{ title: string; body: string; words: number }> {
  let note = "";
  let result = { title, body: content };
  for (let i = 0; i < 2; i++) {
    result = await callJson<{ title: string; body: string }>({
      model: SUMMARY_MODEL,
      system: SHORTEN_SYSTEM,
      messages: [{ role: "user", content: "Title: " + title + "\n\nDraft:\n" + content + note }],
      schema: SHORTEN_SCHEMA,
      maxTokens: 6000,
      effort: "low",
    }, "shortenTo250");
    const n = wordCount(result.body);
    if (n <= 250) return { title: result.title || title, body: result.body, words: n };
    note = "\n\nYour previous version was " + n + " words. It must be 250 words or fewer.";
  }
  const words = result.body.split(/(\s+)/);
  let kept = "";
  let count = 0;
  for (const w of words) {
    if (/\S/.test(w)) count++;
    if (count > 245) break;
    kept += w;
  }
  const cut = kept.lastIndexOf(". ");
  const body = (cut > kept.length * 0.6 ? kept.slice(0, cut + 1) : kept.trimEnd() + "…").trim();
  return { title: result.title || title, body, words: wordCount(body) };
}

// Use Haiku to fill the selected read tool's input schema. An invalid plan
// cannot bypass executeTool validation. Opus can refine an empty result.
export async function primeLookup(query: string, ctx: ToolContext, drive: boolean) {
  const route = routeEvidence(query);
  if (route === "search_docs" || (route === "query_records" && !ctx.isDirector) || (route === "search_drive" && !drive)) return;
  const tool = [...RECORD_TOOLS, ...driveTools([])].find(t => t.name === route);
  if (!tool) return;
  try {
    const input = await callJson<Record<string, unknown>>({
      model: FAST_MODEL, ctx, effort: "low", maxTokens: 1400, schema: tool.input_schema,
      system: "Prepare one read-only " + route + " call for today's date " + new Date().toISOString().slice(0, 10) +
        ". " + tool.description + " Use only filters the user requested. Omit unused properties. For event attendance use list, not count. " +
        "For training completion questions list matching chapters. Never count mentions or chapters as students. Search meetings for decisions. Search by short consecutive keywords without dates. For a photo, find its folder.",
      messages: [{ role: "user", content: query }],
    }, "primeLookup");
    const result = await executeTool(route, input, ctx);
    ctx.transcript.push(route + " " + JSON.stringify(input) + "\n" + result.content);
  } catch {
    console.warn("Initial lookup unavailable. Retrying in answer tool loop.");
  }
}
