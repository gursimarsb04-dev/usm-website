// usm-agent: runs a Slack question on the Managed Agents runtime.
//
// Called only by second-brain-slack (service-role bearer) when AGENT_RUNTIME=managed and the
// channel's agent_configs row says 'managed'. It answers synchronously with 409 + a reason when the
// question should go down the legacy path (not managed, over budget, Slack user not linked), so the
// Slack bot can answer the old way. Otherwise it answers 202 at once and does the run in the
// background, then posts the reply in the thread.
//
// Secrets: ANTHROPIC_API_KEY, AGENT_RUN_TOKEN_SECRET, USM_MCP_URL (the deployed usm-mcp URL),
// SLACK_BOT_TOKEN, SITE_URL, plus the SUPABASE_* the other functions use.
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import { bearer, signRunToken } from "../_shared/agent-token.ts";
import { adminClient, isPrivilegedToken } from "../second-brain-slack/brain.ts";
import { slackApi } from "../second-brain-slack/slack.ts";
import { agentBlocks, fallbackText } from "./render.ts";
import { anthropicApi, supabaseDb } from "./clients.ts";
import { execute, precheck, type TurnInput } from "./run.ts";

async function react(channel: string, ts: string, ok: boolean) {
  await slackApi("reactions.remove", { channel, timestamp: ts, name: "eyes" });
  await slackApi("reactions.add", { channel, timestamp: ts, name: ok ? "white_check_mark" : "warning" });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!isPrivilegedToken(bearer(req))) return new Response("unauthorized", { status: 401 });

  let body: TurnInput & { ts?: string };
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!body?.channel || !body.threadTs || !body.slackUser || !body.question) return new Response("missing fields", { status: 400 });

  const secret = Deno.env.get("AGENT_RUN_TOKEN_SECRET") ?? "";
  const mcpUrl = Deno.env.get("USM_MCP_URL") ?? "";
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  if (secret.length < 32 || !mcpUrl || !apiKey) {
    return Response.json({ go: false, reason: "not_configured" }, { status: 409 });
  }

  const db = supabaseDb();
  const pre = await precheck(body, db).catch((e) => {
    console.error("precheck failed:", (e as Error).message);
    return { go: false as const, reason: "not_configured" as const };
  });
  if (!pre.go) return Response.json(pre, { status: 409 });

  const api = anthropicApi(new Anthropic({ apiKey, maxRetries: 2 }));
  const work = (async () => {
    const r = await execute(body, pre, {
      api,
      db,
      mcpUrl,
      sign: (c) => signRunToken(c, secret),
    });
    const { data } = await adminClient().from("agent_runs").select("approval_ids").eq("id", r.runId).maybeSingle();
    const approvals = (data?.approval_ids as string[] | undefined)?.length ?? 0;
    await slackApi("chat.postMessage", {
      channel: body.channel,
      thread_ts: body.threadTs,
      text: fallbackText(r),
      blocks: agentBlocks(r, approvals, Deno.env.get("SITE_URL") ?? null),
      unfurl_links: false,
    });
    if (body.ts) await react(body.channel, body.ts, r.status === "done");
  })().catch((e) => console.error("usm-agent run failed:", (e as Error).message));

  // @ts-ignore EdgeRuntime is provided by the Supabase Edge Runtime
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(work);
  else await work;
  return Response.json({ go: true }, { status: 202 });
});
