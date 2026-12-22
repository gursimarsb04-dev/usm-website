// Cost and quality spike: runs the parity questions through the legacy single-shot bot and the
// Managed Agents coworker, then reports cost, latency, citations and figures that appear in an
// answer but in none of the sources it saw.
//
// Nothing is posted to Slack. Managed runs are logged in agent_runs with trigger 'spike' and count
// against the agent's monthly budget.
//
// Needs: migrations through 026 applied, usm-mcp deployed, `ant apply` done and the IDs in
// agent_configs (see agent/README.md), and these env vars:
//   ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY (Second Brain
//   embeddings), AGENT_RUN_TOKEN_SECRET (same as the deployed functions), USM_MCP_URL,
//   optional GOOGLE_SERVICE_ACCOUNT_JSON (Drive tools on the legacy path).
//
// Run from supabase/functions:
//   DENO_NO_PACKAGE_JSON=1 deno run --node-modules-dir=none -A ../../scripts/agent-cost-spike.ts \
//     --profile <director profile uuid> [--only q01,q05] [--legacy-only|--managed-only] [--out report.json]
import { parseArgs } from "jsr:@std/cli@1/parse-args";
import { type BudgetState, estimateCostCents, inventedFigures } from "../supabase/functions/_shared/agent-budget.ts";
import { signRunToken } from "../supabase/functions/_shared/agent-token.ts";
import { generateCard } from "../supabase/functions/second-brain-slack/llm.ts";
import { formatContext, retrieve } from "../supabase/functions/second-brain-slack/retrieval.ts";
import { ToolContext } from "../supabase/functions/second-brain-slack/tools.ts";
import type { Workflow } from "../supabase/functions/second-brain-slack/text.ts";
import { anthropicApi, supabaseDb } from "../supabase/functions/usm-agent/clients.ts";
import { execute } from "../supabase/functions/usm-agent/run.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";

interface Question {
  id: string;
  workflow: Workflow;
  question: string;
}
interface Row {
  id: string;
  path: "legacy" | "managed";
  status: string;
  latency_ms: number;
  cost_cents: number;
  citations: number;
  tool_calls: number;
  invented: string[];
  answer_preview: string;
  error?: string;
}

const args = parseArgs(Deno.args, { string: ["profile", "only", "out"], boolean: ["legacy-only", "managed-only"] });
const need = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error("Set " + k);
  return v;
};

const all: Question[] = JSON.parse(await Deno.readTextFile(new URL("../agent/parity/questions.json", import.meta.url))).questions;
const only = args.only ? new Set(args.only.split(",")) : null;
const questions = all.filter((q) => !only || only.has(q.id));

// Legacy usage is read off the Messages API responses (the legacy path does not stream).
let legacyUsage: { model: string; usage: Record<string, number> }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const res = await realFetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("api.anthropic.com/v1/messages")) {
    try {
      const j = await res.clone().json();
      if (j?.usage && j?.model) legacyUsage.push({ model: j.model, usage: j.usage });
    } catch { /* not JSON */ }
  }
  return res;
};

const citations = (t: string) => new Set(t.match(/\[\d{1,2}\]/g) ?? []).size;

async function runLegacy(q: Question): Promise<Row> {
  legacyUsage = [];
  const t0 = performance.now();
  try {
    const r = await retrieve(q.question, q.workflow, 10);
    const ctx = new ToolContext(r.rows.length + 1);
    const drive = Boolean(Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON"));
    const out = await generateCard({
      history: [], question: q.question, userId: null, contextText: formatContext(r.rows), websiteCopy: "",
      workflowHint: q.workflow, historical: false,
      tools: drive ? { drive: true, web: q.workflow === "grants", grantCheck: q.workflow === "grants", ctx } : undefined,
    });
    const text = out.card.body;
    const evidence = formatContext(r.rows) + "\n" + ctx.transcript.join("\n");
    return {
      id: q.id, path: "legacy", status: "done", latency_ms: Math.round(performance.now() - t0),
      cost_cents: Math.round(legacyUsage.reduce((s, u) => s + estimateCostCents(u.model, u.usage), 0) * 100) / 100,
      citations: out.card.sources_used.length, tool_calls: ctx.transcript.length,
      invented: inventedFigures(text, evidence), answer_preview: text.slice(0, 400),
    };
  } catch (e) {
    return { id: q.id, path: "legacy", status: "error", latency_ms: Math.round(performance.now() - t0), cost_cents: 0, citations: 0, tool_calls: 0, invented: [], answer_preview: "", error: (e as Error).message };
  }
}

async function runManaged(q: Question, state: BudgetState, profileId: string): Promise<Row> {
  const secret = need("AGENT_RUN_TOKEN_SECRET");
  const t0 = performance.now();
  const r = await execute(
    { channel: "spike", threadTs: "spike-" + q.id + "-" + Date.now(), slackUser: "spike", question: q.question },
    { state, profile: { id: profileId, role: "director" } },
    {
      api: anthropicApi(new Anthropic({ apiKey: need("ANTHROPIC_API_KEY") })),
      db: supabaseDb(),
      mcpUrl: need("USM_MCP_URL"),
      sign: (c) => signRunToken(c, secret),
      trigger: "spike",
      timeoutMs: 300_000,
    },
  );
  return {
    id: q.id, path: "managed", status: r.status, latency_ms: Math.round(performance.now() - t0), cost_cents: r.costCents,
    citations: citations(r.text), tool_calls: r.toolCalls.length, invented: inventedFigures(r.text, r.evidence.join("\n")),
    answer_preview: r.text.slice(0, 400), error: r.error,
  };
}

const rows: Row[] = [];
let state: BudgetState | null = null;
if (!args["legacy-only"]) {
  if (!args.profile) throw new Error("--profile <director profile uuid> is needed for managed runs");
  state = await supabaseDb().budget("default");
  if (!state.agent_id || !state.environment_id) throw new Error("agent_configs has no agent_id/environment_id yet: run `ant apply` first (agent/README.md)");
}
for (const q of questions) {
  if (!args["managed-only"]) rows.push(await runLegacy(q));
  if (state) rows.push(await runManaged(q, { ...state, per_run_cents: Math.max(state.per_run_cents ?? 100, 300) }, args.profile!));
  const last = rows.slice(-2).map((r) => `${r.path} ${r.status} ${r.cost_cents}c ${r.latency_ms}ms inv=${r.invented.length}`).join(" | ");
  console.log(q.id, last);
}

function summary(path: Row["path"]) {
  const rs = rows.filter((r) => r.path === path);
  if (!rs.length) return null;
  const lat = rs.map((r) => r.latency_ms).sort((a, b) => a - b);
  return {
    runs: rs.length,
    ok: rs.filter((r) => r.status === "done").length,
    total_cost_cents: Math.round(rs.reduce((s, r) => s + r.cost_cents, 0) * 100) / 100,
    avg_cost_cents: Math.round((rs.reduce((s, r) => s + r.cost_cents, 0) / rs.length) * 100) / 100,
    p50_latency_ms: lat[Math.floor(lat.length / 2)],
    avg_citations: Math.round((rs.reduce((s, r) => s + r.citations, 0) / rs.length) * 10) / 10,
    answers_with_invented_figures: rs.filter((r) => r.invented.length).map((r) => ({ id: r.id, figures: r.invented })),
  };
}
const report = { at: new Date().toISOString(), legacy: summary("legacy"), managed: summary("managed"), rows };
console.log(JSON.stringify({ legacy: report.legacy, managed: report.managed }, null, 2));
if (args.out) await Deno.writeTextFile(args.out, JSON.stringify(report, null, 2));
