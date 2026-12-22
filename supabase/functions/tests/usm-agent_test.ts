import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { budgetMode, estimateCostCents, inventedFigures, sessionCapCents } from "../_shared/agent-budget.ts";
import { signRunToken, verifyRunToken } from "../_shared/agent-token.ts";
import { agentRuntimeEnabled, handOff } from "../second-brain-slack/agent-route.ts";
import { TOOLS } from "../usm-mcp/catalog.ts";
import { handleRpc, type McpDeps, type RpcResponse } from "../usm-mcp/protocol.ts";
import { agentBlocks } from "../usm-agent/render.ts";
import { type AgentApi, type AgentDb, type AgentEvent, execute, precheck, type SessionRow } from "../usm-agent/run.ts";

const SECRET = "x".repeat(40);
const SUB = "50000000-0000-4000-8000-000000000001";
const RID = "f6000000-0000-4000-8000-000000000001";

// ── Run token ──────────────────────────────────────────────────────────────
Deno.test("run token round-trips and rejects tampering, other secrets and expiry", async () => {
  const t = await signRunToken({ sub: SUB, rid: RID, exp: 2_000 }, SECRET);
  assertEquals((await verifyRunToken(t, SECRET, 1_000))?.sub, SUB);
  assertEquals(await verifyRunToken(t, SECRET, 2_000), null);
  assertEquals(await verifyRunToken(t, "y".repeat(40), 1_000), null);
  const [p, body, sig] = t.split(".");
  const forged = p + "." + btoa(JSON.stringify({ sub: "d0000000-0000-4000-8000-000000000001", rid: RID, exp: 9e9, v: 1 })).replace(/=+$/, "") + "." + sig;
  assertEquals(await verifyRunToken(forged, SECRET, 1_000), null);
  assertEquals(await verifyRunToken(body, SECRET, 1_000), null);
  assertEquals(await verifyRunToken(null, SECRET), null);
});

// ── Budget ─────────────────────────────────────────────────────────────────
Deno.test("budget: 80% falls back, 100% stops, per-turn cap never exceeds what is left", () => {
  assertEquals([budgetMode(3999, 5000), budgetMode(4000, 5000), budgetMode(5000, 5000), budgetMode(1, 0)],
    ["normal", "fallback", "stopped", "stopped"]);
  const state = { runtime: "managed" as const, mode: "normal" as const, cap_cents: 5000, spent_cents: 4950, per_run_cents: 100 };
  assertEquals(sessionCapCents(state, 0), 50);
  assertEquals(sessionCapCents(state, 120.4), 171);
  assertEquals(sessionCapCents({ ...state, spent_cents: 5000 }, 0), null);
  assertEquals(estimateCostCents("claude-opus-5-6", { input_tokens: 1_000_000, output_tokens: 100_000 }), 600);
});

Deno.test("invented-figure check flags numbers the sources do not contain", () => {
  const evidence = "Attendance: 412 students across 18 chapters (as of 2026-11-01). Budget $25,000.";
  assertEquals(inventedFigures("We reached 412 students in 18 chapters [1], with a $25,000 budget in 2026.", evidence), []);
  assertEquals(inventedFigures("We reached 450 students and 95% retention.", evidence), ["450", "95%"]);
});

// ── MCP server ─────────────────────────────────────────────────────────────
function mcpDeps(verdicts: Record<string, Record<string, unknown>>, externalText = "") {
  const calls: { kind: string; tool: string }[] = [];
  const deps: McpDeps = {
    policy(tool) {
      calls.push({ kind: "policy", tool });
      return Promise.resolve(verdicts[tool] ?? { error: "unknown tool" });
    },
    external(tool) {
      calls.push({ kind: "external", tool });
      return Promise.resolve(externalText);
    },
  };
  return { deps, calls };
}
const call = (name: string, args: Record<string, unknown> = {}) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
// deno-lint-ignore no-explicit-any
const resultOf = (r: unknown) => (r as RpcResponse).result as any;

Deno.test("mcp: initialize, tools/list, notifications and unknown methods", async () => {
  const { deps } = mcpDeps({});
  const init = resultOf(await handleRpc({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } }, deps));
  assertEquals([init.protocolVersion, init.serverInfo.name], ["2025-06-18", "usm-mcp"]);
  const list = resultOf(await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, deps));
  assertEquals(list.tools.length, TOOLS.length);
  assertEquals(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, deps), null);
  assertEquals(((await handleRpc({ jsonrpc: "2.0", id: 2, method: "resources/list" }, deps)) as RpcResponse).error?.code, -32601);
});

Deno.test("mcp: every write tool is answered only by the policy check (an approval), never run directly", async () => {
  for (const t of TOOLS.filter((x) => x.kind === "write")) {
    const { deps, calls } = mcpDeps({ [t.name]: { approval_id: "a1", status: "pending" } });
    const r = resultOf(await handleRpc(call(t.name, { summary: "x" }), deps));
    assertEquals(calls, [{ kind: "policy", tool: t.name }]);
    assertStringIncludes(r.content[0].text, "pending");
  }
});

Deno.test("mcp: a policy refusal is an error result and the tool never runs", async () => {
  const { deps, calls } = mcpDeps({ search_drive: { error: "This tool is turned off for you by USM's agent policy." } }, "secret files");
  const r = resultOf(await handleRpc(call("search_drive", { query: "x" }), deps));
  assertEquals([r.isError, calls.length], [true, 1]);
  const unknown = resultOf(await handleRpc(call("drop_tables"), deps));
  assertEquals(unknown.isError, true);
});

Deno.test("mcp: tool output is PII-redacted", async () => {
  const { deps } = mcpDeps({ search_brain: { allowed: true }, get_record: { name: "Pat", note: "call 312-555-0199 or pat@gmail.com" } },
    "Donor Jane gave $5,000 last year; reach her at jane.doe@yahoo.com. Team: info@unitedsikhmovement.org");
  const ext = resultOf(await handleRpc(call("search_brain", { query: "x" }), deps)).content[0].text as string;
  assert(!ext.includes("jane.doe@yahoo.com") && !ext.includes("$5,000"));
  assertStringIncludes(ext, "info@unitedsikhmovement.org");
  const rec = resultOf(await handleRpc(call("get_record", { type: "person", id: SUB }), deps)).content[0].text as string;
  assert(!rec.includes("312-555-0199") && !rec.includes("pat@gmail.com"));
});

// ── Agent run loop ─────────────────────────────────────────────────────────
function fakeDb(over: Partial<AgentDb> = {}) {
  const log: Record<string, unknown>[] = [];
  let session: SessionRow | null = null;
  const db: AgentDb = {
    budget: () => Promise.resolve({ runtime: "managed", mode: "normal", agent_id: "agent_abc123", environment_id: "env_abc123", cap_cents: 5000, spent_cents: 0, per_run_cents: 100 }),
    profileForSlack: (u) => Promise.resolve(u === "U0SEVA001" ? { id: SUB, role: "sevadaar" } : null),
    profileById: () => Promise.resolve(null),
    routineProfileId: () => Promise.resolve(null),
    findSession: () => Promise.resolve(session),
    createSession: (row) => {
      session = { id: "s-1", anthropic_session_id: null, vault_id: null, credential_id: null, list_cost_cents: 0 };
      log.push({ createSession: row });
      return Promise.resolve(session);
    },
    updateSession: (_id, patch) => {
      session = { ...session!, ...patch };
      return Promise.resolve();
    },
    startRun: (row) => {
      log.push({ startRun: row });
      return Promise.resolve(RID);
    },
    finishRun: (_id, patch) => {
      log.push({ finishRun: patch });
      return Promise.resolve();
    },
    ...over,
  };
  return { db, log };
}

function fakeApi(events: AgentEvent[], cost = 37) {
  const calls: string[] = [];
  const api: AgentApi = {
    createVault: () => (calls.push("createVault"), Promise.resolve("vlt_1")),
    createCredential: (_v, url, token) => (calls.push("createCredential " + url + " " + token.slice(0, 6)), Promise.resolve("cred_1")),
    updateCredential: () => (calls.push("updateCredential"), Promise.resolve()),
    createSession: (a) => (calls.push("createSession cap=" + a.capCents), Promise.resolve("sesn_1")),
    setBudget: (_s, cap) => (calls.push("setBudget " + cap), Promise.resolve()),
    stream: () => {
      calls.push("stream");
      return Promise.resolve((async function* () {
        for (const e of events) yield e;
      })());
    },
    sendMessage: (_s, text) => (calls.push("send " + text), Promise.resolve()),
    deny: (_s, id) => (calls.push("deny " + id), Promise.resolve()),
    sessionCostCents: () => Promise.resolve(cost),
  };
  return { api, calls };
}

const input = { channel: "C0TEST01", threadTs: "1.0", slackUser: "U0SEVA001", question: "How many chapters? Email me at me@gmail.com" };

Deno.test("precheck sends anything not ready down the legacy path", async () => {
  assertEquals(await precheck(input, fakeDb().db), { go: true, state: await fakeDb().db.budget(""), profile: { id: SUB, role: "sevadaar" } });
  assertEquals(await precheck({ ...input, slackUser: "U0OTHER01" }, fakeDb().db), { go: false, reason: "unmapped" });
  const over = (mode: "fallback" | "stopped") => fakeDb({ budget: () => Promise.resolve({ runtime: "managed", mode, agent_id: "agent_a1b2c3", environment_id: "env_a1b2c3" }) }).db;
  assertEquals((await precheck(input, over("fallback"))).go, false);
  assertEquals(await precheck(input, over("stopped")), { go: false, reason: "stopped" });
  assertEquals(await precheck(input, fakeDb({ budget: () => Promise.resolve({ runtime: "legacy", mode: "normal" }) }).db), { go: false, reason: "not_managed" });
});

Deno.test("execute: vault + capped session, redacted question, denied asks, cost recorded", async () => {
  const { db, log } = fakeDb();
  const { api, calls } = fakeApi([
    { type: "session.status_running" },
    { type: "agent.mcp_tool_use", id: "ev1", name: "get_metric", evaluated_permission: "allow" },
    { type: "agent.mcp_tool_use", id: "ev2", name: "propose_grant_stage", evaluated_permission: "ask" },
    { type: "agent.message", content: [{ type: "text", text: "We have 18 chapters (as of 1 Nov). Reach Pat at 312-555-0199." }] },
    { type: "session.status_idle", stop_reason: { type: "requires_action" } },
    { type: "session.status_idle", stop_reason: { type: "end_turn" } },
    { type: "agent.message", content: [{ type: "text", text: "never read" }] },
  ]);
  const pre = await precheck(input, db);
  assert(pre.go);
  const r = await execute(input, pre, { api, db, mcpUrl: "https://x.supabase.co/functions/v1/usm-mcp", sign: (c) => signRunToken(c, SECRET), now: () => 1_000_000 });
  assertEquals(r.status, "done");
  assertEquals(r.toolCalls, ["get_metric", "propose_grant_stage"]);
  assert(r.text.includes("18 chapters") && !r.text.includes("312-555-0199") && !r.text.includes("never read"));
  assertEquals(r.costCents, 37);
  assert(calls.includes("createSession cap=100"));
  assert(calls.includes("deny ev2"));
  assert(calls.some((c) => c.startsWith("createCredential https://x.supabase.co/functions/v1/usm-mcp usmrt.")));
  assert(calls.indexOf("stream") < calls.findIndex((c) => c.startsWith("send ")), "stream opens before the message is sent");
  assert(!calls.find((c) => c.startsWith("send "))!.includes("me@gmail.com"), "question is redacted before it leaves");
  const fin = log.find((l) => "finishRun" in l)!.finishRun as Record<string, unknown>;
  assertEquals([fin.status, fin.cost_cents], ["done", 37]);

  // Same thread again: token refreshed, budget raised by one turn on top of what the session spent.
  const second = fakeApi([{ type: "agent.message", content: [{ type: "text", text: "ok" }] }, { type: "session.status_idle", stop_reason: { type: "end_turn" } }], 60);
  const r2 = await execute(input, pre, { api: second.api, db, mcpUrl: "u", sign: (c) => signRunToken(c, SECRET) });
  assertEquals(second.calls.slice(0, 2), ["updateCredential", "setBudget 137"]);
  assertEquals(r2.costCents, 23);
});

Deno.test("execute: budget_reached is 'stopped', errors are recorded, silence times out", async () => {
  const { db } = fakeDb();
  const pre = await precheck(input, db);
  assert(pre.go);
  const sign = (c: { sub: string; rid: string; exp: number }) => signRunToken(c, SECRET);
  const capped = await execute(input, pre, { api: fakeApi([{ type: "session.status_idle", stop_reason: { type: "budget_reached" } }]).api, db, mcpUrl: "u", sign });
  assertEquals(capped.status, "stopped");

  const broken = fakeApi([]);
  broken.api.sendMessage = () => Promise.reject(new Error("boom"));
  const err = await execute(input, pre, { api: broken.api, db: fakeDb().db, mcpUrl: "u", sign });
  assertEquals([err.status, err.error], ["error", "boom"]);

  const silent = fakeApi([]);
  silent.api.stream = () => Promise.resolve({ [Symbol.asyncIterator]: () => ({ next: () => new Promise<IteratorResult<AgentEvent>>(() => {}) }) });
  const slow = await execute(input, pre, { api: silent.api, db: fakeDb().db, mcpUrl: "u", sign, timeoutMs: 20 });
  assertEquals(slow.status, "timeout");
});

Deno.test("agent reply blocks are redacted and point at the Review queue", () => {
  const blocks = agentBlocks({ status: "done", text: "Call me at 312-555-0199", toolCalls: ["a", "b"] }, 1, "https://www.example.org/");
  const all = JSON.stringify(blocks);
  assert(!all.includes("312-555-0199"));
  assertStringIncludes(all, "2 tool calls");
  assertStringIncludes(all, "<https://www.example.org/portal/review|Review queue>");
  assert(!all.includes('"type":"actions"'), "no buttons, so legacy block_actions are untouched");
});

// ── Slack routing ──────────────────────────────────────────────────────────
Deno.test("routing: off by default, legacy on any refusal or failure", async () => {
  assertEquals([agentRuntimeEnabled(undefined), agentRuntimeEnabled("legacy"), agentRuntimeEnabled(" Managed ")], [false, false, true]);
  const resp = (status: number, body: unknown = {}) => (() => Promise.resolve(new Response(JSON.stringify(body), { status }))) as typeof fetch;
  const hand = { channel: "C1", threadTs: "1", ts: "1", slackUser: "U1", question: "q" };
  const opts = { url: "https://x.supabase.co", key: "k" };
  assertEquals(await handOff(hand, { ...opts, fetcher: resp(202) }), "agent");
  assertEquals(await handOff(hand, { ...opts, fetcher: resp(409, { reason: "stopped" }) }), "stopped");
  assertEquals(await handOff(hand, { ...opts, fetcher: resp(409, { reason: "unmapped" }) }), "legacy");
  assertEquals(await handOff(hand, { ...opts, fetcher: resp(500) }), "legacy");
  assertEquals(await handOff(hand, { ...opts, fetcher: (() => Promise.reject(new Error("down"))) as typeof fetch }), "legacy");
  assertEquals(await handOff({ ...hand, slackUser: "" }, { ...opts, fetcher: resp(202) }), "legacy");
});
