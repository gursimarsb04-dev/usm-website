// Claude calls for the Slack bot: query rewriting, card generation, 250-word shortening.
// Structured JSON output via output_config.format (Claude Opus 5.5 rejects forced tool_choice).
// Failure ladder per call: configured model -> claude-haiku-4-5 (what the live bot already uses)
// with structured output -> claude-haiku-4-5 with JSON-in-text. So a model/feature issue degrades, not breaks.
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import {
  CARD_SCHEMA,
  type CardOutput,
  REWRITE_SCHEMA,
  REWRITE_SYSTEM,
  SHORTEN_SCHEMA,
  SHORTEN_SYSTEM,
  SYSTEM_PROMPT,
} from "./prompt.ts";
import type { HistoryMessage } from "./slack.ts";
import { truncate, wordCount, type Workflow, WORKFLOWS } from "./text.ts";

export const DRAFT_MODEL = Deno.env.get("SECOND_BRAIN_DRAFT_MODEL") ?? "claude-opus-5-5";
export const FAST_MODEL = Deno.env.get("SECOND_BRAIN_FAST_MODEL") ?? "claude-haiku-5-5";
const LEGACY_MODEL = "claude-haiku-4-5";
type Effort = "low" | "medium" | "high";
const DRAFT_EFFORT = (Deno.env.get("SECOND_BRAIN_DRAFT_EFFORT") ?? "medium") as Effort;

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const SERVER_FALLBACK_MODELS = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5-[12])$/;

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

async function attempt(call: JsonCall, mode: "primary" | "legacy" | "legacy_text"): Promise<string> {
  const c = anthropic();
  const format = { type: "json_schema" as const, schema: call.schema };
  if (mode === "primary") {
    if (SERVER_FALLBACK_MODELS.test(call.model)) {
      const r = await c.beta.messages.create({
        model: call.model,
        max_tokens: call.maxTokens,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: call.effort, format },
        system: call.system,
        messages: call.messages,
      });
      return readText(r);
    }
    const r = await c.messages.create({
      model: call.model,
      max_tokens: call.maxTokens,
      output_config: { effort: call.effort, format },
      system: call.system,
      messages: call.messages,
    });
    return readText(r);
  }
  if (mode === "legacy") {
    const r = await c.messages.create({
      model: LEGACY_MODEL,
      max_tokens: Math.min(call.maxTokens, 8000),
      output_config: { format },
      system: call.system,
      messages: call.messages,
    });
    return readText(r);
  }
  const r = await c.messages.create({
    model: LEGACY_MODEL,
    max_tokens: Math.min(call.maxTokens, 8000),
    system: call.system + "\n\nReturn ONLY one JSON object (no prose, no code fences) that matches this JSON Schema:\n" +
      JSON.stringify(call.schema),
    messages: call.messages,
  });
  return readText(r);
}

async function callJson<T>(call: JsonCall, label: string): Promise<T> {
  const modes: ("primary" | "legacy" | "legacy_text")[] = call.model === LEGACY_MODEL
    ? ["legacy", "legacy_text"]
    : ["primary", "legacy", "legacy_text"];
  let lastErr: unknown = null;
  for (const mode of modes) {
    const started = Date.now();
    try {
      const out = parseJson<T>(await attempt(call, mode));
      console.log(label, "ok via", mode === "primary" ? call.model : LEGACY_MODEL + "/" + mode, "in", Date.now() - started, "ms");
      return out;
    } catch (e) {
      lastErr = e;
      const status = e instanceof Anthropic.APIError ? " HTTP " + e.status : "";
      console.error(label, "failed via", mode + status + ":", (e as Error).message);
      if (e instanceof Anthropic.AuthenticationError) break; // a bad key will not get better on retry
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(label + " failed");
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
): Promise<{ query: string; workflow: Workflow | null }> {
  const transcript = history.slice(-8).map((h) => (h.role === "assistant" ? "Bot: " : "") + truncate(h.content, 1500)).join("\n\n");
  try {
    const out = await callJson<{ standalone_query: string; workflow: string }>({
      model: FAST_MODEL,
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
    return { query: q || latest, workflow: w };
  } catch {
    return { query: latest, workflow: null };
  }
}

export async function generateCard(args: {
  history: HistoryMessage[];
  question: string;
  userId: string | null;
  contextText: string;
  websiteCopy: string;
  workflowHint: Workflow;
  historical: boolean;
}): Promise<CardOutput> {
  const parts = [
    "SECOND BRAIN EXCERPTS (cite by number):",
    args.contextText,
  ];
  if (args.workflowHint === "website") {
    parts.push("", "LIVE WEBSITE COPY (published, current rows from the site database):", args.websiteCopy || "(none found: use [Director to confirm current copy])");
  }
  parts.push(
    "",
    "Router hint: this looks like the \"" + args.workflowHint + "\" workflow. Override only if clearly wrong.",
    args.historical ? "The director is asking about history/past status: Outdated records may be discussed, labeled as Outdated." : "Do not present Outdated records as active.",
    "",
    "Latest message" + (args.userId ? " from <@" + args.userId + ">" : "") + ":",
    args.question,
  );
  const isDraft = args.workflowHint !== "answer";
  const out = await callJson<CardOutput>({
    model: DRAFT_MODEL,
    system: SYSTEM_PROMPT,
    messages: withFinalUser(args.history, parts.join("\n")),
    schema: CARD_SCHEMA,
    maxTokens: 16000,
    effort: isDraft ? DRAFT_EFFORT : "low",
  }, "generateCard");
  return normalizeCard(out, args.workflowHint);
}

function normalizeCard(o: Partial<CardOutput>, hint: Workflow): CardOutput {
  const wc = o.website_change ?? ({} as CardOutput["website_change"]);
  const ad = o.ad_set ?? ({} as CardOutput["ad_set"]);
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((s) => s.trim()) : []);
  return {
    workflow: WORKFLOWS.includes(o.workflow as Workflow) ? (o.workflow as Workflow) : hint,
    title: truncate(String(o.title ?? "").trim() || "USM Second Brain", 140),
    body: String(o.body ?? "").trim(),
    sources_used: Array.isArray(o.sources_used) ? o.sources_used.map(Number).filter(Number.isInteger) : [],
    needs_director_confirmation: Boolean(o.needs_director_confirmation),
    website_change: {
      target_page: String(wc.target_page ?? ""),
      target_section: String(wc.target_section ?? ""),
      change_summary: String(wc.change_summary ?? ""),
      current_copy: String(wc.current_copy ?? ""),
      proposed_copy: String(wc.proposed_copy ?? ""),
      review_flags: arr(wc.review_flags),
    },
    ad_set: {
      campaign_theme: String(ad.campaign_theme ?? ""),
      landing_page: String(ad.landing_page ?? ""),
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
      model: DRAFT_MODEL,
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
