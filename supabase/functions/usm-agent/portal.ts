import { answerQuestion } from "../second-brain-slack/answer.ts";
import { adminClient } from "../second-brain-slack/brain.ts";
import { answerModel, isTier, rewriteQuery } from "../second-brain-slack/llm.ts";
import { type PriorReply, readSourceMap, requiresDirector } from "../second-brain-slack/memory.ts";
import { redactPII } from "../second-brain-slack/pii.ts";
import { SITE_ORIGIN } from "../second-brain-slack/prompt.ts";
import { isReferential, routeWorkflow } from "../second-brain-slack/text.ts";
import { ToolContext } from "../second-brain-slack/tools.ts";
import type { AgentDb, TurnInput } from "./run.ts";

// The Ask panel appends visible page text. Keep it out of classification,
// follow-up rewrites and searches, including future turns in this conversation.
export function splitPortalQuestion(input: string) {
  const marker = input.indexOf("\n\n(Asked from the portal page");
  return {
    question: redactPII(marker < 0 ? input : input.slice(0, marker)).text.slice(0, 4000),
    pageContext: marker < 0 ? "" : redactPII(input.slice(marker)).text.slice(0, 12000),
  };
}

// Portal Ask already sends a service-authenticated profile and a user-scoped
// conversation id. Keep notes, routines and managed sessions on the agent path.
export async function portalAsk(body: TurnInput, db: AgentDb): Promise<Response | null> {
  if (!body.profileId || body.channel !== "portal" || !body.threadTs.startsWith(body.profileId + ":")) {
    return new Response("Invalid portal conversation", { status: 403 });
  }
  const budget = await db.budget("channel:portal");
  if (budget.runtime === "managed" || body.question.startsWith("These are meeting notes. Pull out the action items")) return null;
  if (budget.mode !== "normal") return Response.json({ go: false, reason: budget.mode }, { status: 409 });
  const profile = await db.profileById(body.profileId);
  if (!profile || !["director", "usm_admin", "sevadaar"].includes(profile.role)) {
    return Response.json({ go: false, reason: "unmapped" }, { status: 409 });
  }

  const started = Date.now();
  const { question, pageContext } = splitPortalQuestion(body.question);
  const client = adminClient();
  const ctx = new ToolContext(1);
  ctx.isDirector = profile.role !== "sevadaar";
  const run = await db.startRun({
    profile_id: profile.id,
    trigger: "portal",
    runtime: "legacy",
    channel: body.channel,
    thread_ts: body.threadTs,
    question,
    model: answerModel(question),
  });
  try {
    ctx.authorize = async (tool, input) => {
      const name = tool === "search_docs" ? "search_brain" : tool === "get_metric" && !input.key ? "list_metrics" : tool;
      const { data, error } = await client.rpc("agent_tool", {
        p_actor: profile.id,
        p_run: run,
        p_tool: name,
        p_args: input,
      });
      if (error || !data || data.error || (!["list_metrics", "get_metric"].includes(name) && data.allowed !== true)) {
        throw new Error("Tool unavailable for this account");
      }
    };
    const { data } = await client.from("agent_runs").select("id,question,answer_preview,sources")
      .eq("profile_id", profile.id).eq("thread_ts", body.threadTs).eq("trigger", "portal")
      .eq("runtime", "legacy").eq("status", "done").order("created_at", { ascending: false }).limit(3);
    const priorReplies: PriorReply[] = (data ?? [])
      .filter((r) => ctx.isDirector || !readSourceMap(r.sources).some(requiresDirector))
      .map((r) => ({
        title: splitPortalQuestion(r.question).question,
        content: r.answer_preview,
        message_ts: r.id,
        sources: readSourceMap(r.sources),
      }));
    const history = priorReplies.slice().reverse().flatMap((r) => [
      { role: "user" as const, content: r.title },
      { role: "assistant" as const, content: r.content },
    ]);
    const searchQuery = history.length && isReferential(question)
      ? (await rewriteQuery(history, question, null, ctx)).query
      : question;
    const { raw, sources, sourceMap, route } = await answerQuestion({
      history,
      priorReplies,
      question,
      pageContext,
      searchQuery,
      workflow: routeWorkflow(question) ?? "answer",
      userId: null,
      ctx,
      maxTier: isTier(body.maxTier) ? body.maxTier : null,
    });
    const footer = sources.map((s) => "[" + s.n + "] " + s.title + (s.url ? " " + s.url : "")).join("\n");
    const text = [
      raw.workflow === "website"
        ? "Suggested copy only. No change was submitted. " + SITE_ORIGIN + "/portal/review\n" + raw.website_change.proposed_copy
        : raw.body,
      footer,
    ].filter(Boolean).join("\n\n");
    await db.finishRun(run, {
      status: "done",
      answer_preview: text.slice(0, 1000),
      sources: sourceMap,
      model: route.model,
      cost_cents: ctx.costCents,
      latency_ms: Date.now() - started,
      finished_at: new Date().toISOString(),
    });
    return Response.json({
      go: true,
      status: "done",
      run_id: run,
      text,
      tool_calls: ctx.calls.length,
      model: route.model,
      tier: route.tier,
      cost_cents: ctx.costCents,
      approvals: 0,
      dashboards: [],
    });
  } catch (e) {
    await db.finishRun(run, { status: "error", cost_cents: ctx.costCents, finished_at: new Date().toISOString() });
    console.error("portal Ask failed", (e as Error).name);
    return Response.json({ error: "Could not answer right now." }, { status: 502 });
  }
}
