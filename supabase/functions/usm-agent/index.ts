// usm-agent: runs a Slack question on the Managed Agents runtime.
//
// Called only by second-brain-slack (service-role bearer) when AGENT_RUNTIME=managed and the
// channel's agent_configs row says 'managed'. It answers synchronously with 409 + a reason when the
// question should go down the legacy path (not managed, over budget, Slack user not linked), so the
// Slack bot can answer the old way. Otherwise it answers 202 at once and does the run in the
// background, then posts the reply in the thread.
//
// mode "sync" (portal chat, scheduled posts): waits for the answer (110 s at most) and returns it as
// JSON instead of posting. Portal calls pass the signed-in profileId (the web app checked the session);
// scheduled posts pass routine: true and run as agent_configs.routine_profile_id.
//
// Secrets: ANTHROPIC_API_KEY, AGENT_RUN_TOKEN_SECRET, USM_MCP_URL (the deployed usm-mcp URL),
// SLACK_BOT_TOKEN, SITE_URL, plus the SUPABASE_* the other functions use.
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import { bearer, signRunToken } from "../_shared/agent-token.ts";
import { adminClient, isPrivilegedToken } from "../second-brain-slack/brain.ts";
import { slackApi } from "../second-brain-slack/slack.ts";
import { agentBlocks, fallbackText } from "./render.ts";
import { anthropicApi, supabaseDb } from "./clients.ts";
import { portalAsk } from "./portal.ts";
import { execute, precheck, type TurnInput } from "./run.ts";

async function react(channel: string, ts: string, ok: boolean) {
  await slackApi("reactions.remove", { channel, timestamp: ts, name: "eyes" });
  await slackApi("reactions.add", { channel, timestamp: ts, name: ok ? "white_check_mark" : "warning" });
}

/** Proposals this run made, and the slugs of any dashboards among them (for preview links). */
async function runProposals(runId: string): Promise<{ count: number; dashboards: string[] }> {
  const db = adminClient();
  const { data } = await db.from("agent_runs").select("approval_ids").eq("id", runId).maybeSingle();
  const ids = (data?.approval_ids as string[] | undefined) ?? [];
  if (!ids.length) return { count: 0, dashboards: [] };
  const { data: rows } = await db.from("approvals").select("kind, payload").in("id", ids);
  const dashboards = (rows ?? []).filter((r) => r.kind === "dashboard" && typeof r.payload?.slug === "string").map((r) => r.payload.slug as string);
  return { count: ids.length, dashboards };
}

type Body = TurnInput & { evalOnly?: boolean; ts?: string; mode?: "slack" | "sync"; trigger?: "portal" | "routine" };

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!isPrivilegedToken(bearer(req))) return new Response("unauthorized", { status: 401 });

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const sync = body?.mode === "sync";
  const asker = sync ? (body.trigger === "routine" ? body.routine === true : Boolean(body.profileId)) : Boolean(body?.slackUser);
  if (!body?.channel || !body.threadTs || !body.question || !asker) return new Response("missing fields", { status: 400 });
  if (!sync) {
    delete body.profileId;
    delete body.routine;
  }

  const secret = Deno.env.get("AGENT_RUN_TOKEN_SECRET") ?? "";
  const mcpUrl = Deno.env.get("USM_MCP_URL") ?? "";
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  const db = supabaseDb();
  if (apiKey && sync && body.trigger === "portal") {
    const answer = await portalAsk(body, db);
    if (answer) return answer;
  }
  if (body.evalOnly) return new Response("Evaluation unavailable", { status: 409 });
  if (secret.length < 32 || !mcpUrl || !apiKey) {
    return Response.json({ go: false, reason: "not_configured" }, { status: 409 });
  }

  const pre = await precheck(body, db).catch((e) => {
    console.error("precheck failed:", (e as Error).message);
    return { go: false as const, reason: "not_configured" as const };
  });
  if (!pre.go) return Response.json(pre, { status: 409 });

  const api = anthropicApi(new Anthropic({ apiKey, maxRetries: 2 }));
  const deps = { api, db, mcpUrl, sign: (c: { sub: string; rid: string; exp: number }) => signRunToken(c, secret) };

  // Portal chat and scheduled posts: wait for the answer and return it; the caller shows or posts it.
  if (sync) {
    const r = await execute(body, pre, { ...deps, trigger: body.trigger === "routine" ? "routine" : "portal", timeoutMs: 110_000 });
    const props = await runProposals(r.runId).catch(() => ({ count: 0, dashboards: [] as string[] }));
    return Response.json({
      go: true, status: r.status, run_id: r.runId, text: r.text, tool_calls: r.toolCalls.length,
      approvals: props.count, dashboards: props.dashboards, evidence: body.trigger === "routine" ? r.evidence : undefined,
    });
  }

  const work = (async () => {
    const r = await execute(body, pre, deps);
    const props = await runProposals(r.runId).catch(() => ({ count: 0, dashboards: [] as string[] }));
    await slackApi("chat.postMessage", {
      channel: body.channel,
      thread_ts: body.threadTs,
      text: fallbackText(r),
      blocks: agentBlocks(r, props.count, Deno.env.get("SITE_URL") ?? null, props.dashboards),
      unfurl_links: false,
    });
    if (body.ts) await react(body.channel, body.ts, r.status === "done");
  })().catch((e) => console.error("usm-agent run failed:", (e as Error).message));

  // @ts-ignore EdgeRuntime is provided by the Supabase Edge Runtime
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(work);
  else await work;
  return Response.json({ go: true }, { status: 202 });
});
