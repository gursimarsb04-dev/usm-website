import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { agentRoutine, blocksText, routineEnabled, routineQuestion } from "../_shared/agent-routines.ts";
import { checkSummary, inputHash } from "../usm-summaries/lib.ts";
import { agentBlocks } from "../usm-agent/render.ts";
import { type AgentDb, precheck } from "../usm-agent/run.ts";
import { TOOL_BY_NAME } from "../usm-mcp/catalog.ts";

const env = (m: Record<string, string>) => (k: string) => m[k];

Deno.test("routines: off unless managed and listed", () => {
  assertEquals(routineEnabled("leadership_pulse", env({})), false);
  assertEquals(routineEnabled("leadership_pulse", env({ AGENT_RUNTIME: "managed" })), false);
  assertEquals(routineEnabled("leadership_pulse", env({ AGENT_RUNTIME: "managed", AGENT_ROUTINES: "freshness_sweeper, leadership_pulse" })), true);
  assertEquals(routineEnabled("event_countdown", env({ AGENT_RUNTIME: "managed", AGENT_ROUTINES: "event_countdown" })), false, "no prompt for it");
});

const msg = {
  text: "Leadership pulse",
  blocks: [{ type: "section", text: { type: "mrkdwn", text: "*Approvals waiting:* 4\n*Chapters with no contact:* 7" } },
    { type: "context", elements: [{ type: "mrkdwn", text: "As of 22 Dec" }] }],
};
const reply = (status: number, body: unknown) => (() => Promise.resolve(new Response(JSON.stringify(body), { status }))) as typeof fetch;
const opts = (f: typeof fetch) => ({ url: "https://x.supabase.co", key: "k", fetcher: f });

Deno.test("routines: facts come from the template's own blocks", () => {
  const t = blocksText(msg.blocks);
  assertStringIncludes(t, "Approvals waiting:* 4");
  assertStringIncludes(t, "As of 22 Dec");
  assertStringIncludes(routineQuestion("leadership_pulse", t), "FACTS");
});

Deno.test("routines: an agent draft is used only when every figure checks out", async () => {
  const good = await agentRoutine("leadership_pulse", "C1", "k1", msg,
    opts(reply(200, { status: "done", text: "• 4 approvals are waiting.\n• 7 chapters need a check-in.", evidence: [] })));
  assert(good);
  assertStringIncludes(JSON.stringify(good.blocks), "7 chapters need a check-in");
  assertStringIncludes(JSON.stringify(good.blocks), "Written by the USM agent");

  const fromTool = await agentRoutine("leadership_pulse", "C1", "k1", msg,
    opts(reply(200, { status: "done", text: "12 grants are open.", evidence: ['{"value":12}'] })));
  assert(fromTool, "a figure from a tool result is allowed");

  assertEquals(await agentRoutine("leadership_pulse", "C1", "k1", msg, opts(reply(200, { status: "done", text: "9 approvals are waiting." }))), null, "invented figure → template");
  assertEquals(await agentRoutine("leadership_pulse", "C1", "k1", msg, opts(reply(200, { status: "timeout", text: "" }))), null);
  assertEquals(await agentRoutine("leadership_pulse", "C1", "k1", msg, opts(reply(409, { go: false, reason: "fallback" }))), null);
  assertEquals(await agentRoutine("leadership_pulse", "C1", "k1", msg, opts((() => Promise.reject(new Error("down"))) as typeof fetch)), null);
  const redacted = await agentRoutine("leadership_pulse", "C1", "k1", msg,
    opts(reply(200, { status: "done", text: "4 approvals; ask pat.doe@gmail.com" })));
  assert(redacted && !JSON.stringify(redacted.blocks).includes("pat.doe@gmail.com"));
});

Deno.test("routines: the request asks usm-agent to run as the routine profile, synchronously", async () => {
  let sent: Record<string, unknown> = {};
  const f = ((_u: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return Promise.resolve(new Response(JSON.stringify({ status: "done", text: "4 approvals." }), { status: 200 }));
  }) as unknown as typeof fetch;
  await agentRoutine("leadership_pulse", "C1", "leadership_pulse:2026-12-21", msg, opts(f));
  assertEquals([sent.mode, sent.trigger, sent.routine, sent.threadTs], ["sync", "routine", true, "routine:leadership_pulse:2026-12-21"]);
});

Deno.test("summaries: redacted, and refused when a figure is not in the record", async () => {
  const input = { record: { name: "Example Funder", last_contact_on: "2026-11-02" }, timeline: [{ verb: "called", summary: "Discussed the 2027 retreat" }] };
  const ok = checkSummary("Funder last contacted on 2026-11-02 about the 2027 retreat. Email jo@gmail.com.", input);
  assert(ok.ok && !ok.summary.includes("jo@gmail.com"));
  const bad = checkSummary("They have 40 members and 3 staff.", input);
  assertEquals(bad.ok, false);
  assertEquals(checkSummary("   ", input).ok, false);
  const money = checkSummary("They gave $25,000 last year.", input);
  assert(money.ok && !money.summary.includes("25,000"), "donation amounts are redacted before the check");
  assertEquals(await inputHash(input), await inputHash(JSON.parse(JSON.stringify(input))));
});

Deno.test("portal and routine askers resolve to profiles; Slack path unchanged", async () => {
  const db = {
    budget: () => Promise.resolve({ runtime: "managed", mode: "normal", agent_id: "agent_abc123", environment_id: "env_abc123" }),
    profileForSlack: () => Promise.resolve(null),
    profileById: (id: string) => Promise.resolve(id === "p-dir" ? { id, role: "director" } : null),
    routineProfileId: (scope: string) => Promise.resolve(scope === "channel:C0PULSE01" ? "p-dir" : null),
  } as unknown as AgentDb;
  const base = { threadTs: "t", question: "q" };
  assertEquals((await precheck({ ...base, channel: "portal", profileId: "p-dir" }, db)).go, true);
  assertEquals(await precheck({ ...base, channel: "portal", profileId: "p-x" }, db), { go: false, reason: "unmapped" });
  assertEquals((await precheck({ ...base, channel: "C0PULSE01", routine: true }, db)).go, true);
  assertEquals(await precheck({ ...base, channel: "C0OTHER01", routine: true }, db), { go: false, reason: "unmapped" });
  assertEquals(await precheck({ ...base, channel: "C1", slackUser: "U1" }, db), { go: false, reason: "unmapped" });
});

Deno.test("drafted dashboards get preview links; junk slugs are dropped", () => {
  const b = JSON.stringify(agentBlocks({ status: "done", text: "Drafted it.", toolCalls: ["propose_dashboard"] }, 1, "https://site.org", ["chapter-health", "bad slug!"]));
  assertStringIncludes(b, "<https://site.org/portal/d/chapter-health?preview=1|Preview chapter-health>");
  assert(!b.includes("bad slug"));
});

Deno.test("new tools are in the catalog with the right kinds", () => {
  assertEquals([TOOL_BY_NAME.get("propose_tasks")?.kind, TOOL_BY_NAME.get("propose_skill_change")?.kind, TOOL_BY_NAME.get("get_record_summary")?.kind],
    ["write", "write", "read"]);
});
