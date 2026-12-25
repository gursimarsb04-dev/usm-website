// usm-mcp: USM's tool server for the Managed Agents runtime (MCP, Streamable HTTP, JSON responses).
//
// Auth: every request carries the run token usm-agent minted (vault static_bearer credential).
// No token, a forged one or an expired one gets 401. The token's subject is the person the agent acts
// for; agent_tool() in SQL applies their role and the tool policy to every call.
//
// Deploy with --no-verify-jwt (the run token is the auth). Secrets: AGENT_RUN_TOKEN_SECRET, plus the
// existing SUPABASE_*, embedding and GOOGLE_SERVICE_ACCOUNT_JSON secrets the Slack bot already uses.
import { bearer, verifyRunToken } from "../_shared/agent-token.ts";
import { adminClient } from "../second-brain-slack/brain.ts";
import { formatContext, retrieve } from "../second-brain-slack/retrieval.ts";
import { executeTool, ToolContext } from "../second-brain-slack/tools.ts";
import { type Workflow, WORKFLOWS } from "../second-brain-slack/text.ts";
import { handleRpc, type McpDeps } from "./protocol.ts";

const JSON_HEADERS = { "Content-Type": "application/json" };

async function external(tool: string, args: Record<string, unknown>): Promise<string> {
  if (tool === "search_brain") {
    const query = String(args.query ?? "").trim();
    if (!query) throw new Error("query is required");
    const wf = WORKFLOWS.includes(args.workflow as Workflow) ? args.workflow as Workflow : "answer";
    const r = await retrieve(query, wf, 10);
    return (r.historical ? "(historical question: Outdated sources included)\n\n" : "") + formatContext(r.rows);
  }
  const ctx = new ToolContext(1);
  // policy() already verified the director profile for query_records.
  ctx.isDirector = tool === "query_records";
  const res = await executeTool(tool, args, ctx);
  if (res.isError) throw new Error(res.content.replace(/^Error:\s*/, ""));
  return res.content;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "POST only (no server stream)" }), { status: 405, headers: { ...JSON_HEADERS, Allow: "POST" } });
  }
  const secret = Deno.env.get("AGENT_RUN_TOKEN_SECRET") ?? "";
  const claims = secret ? await verifyRunToken(bearer(req), secret) : null;
  if (!claims) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { ...JSON_HEADERS, "WWW-Authenticate": 'Bearer realm="usm-mcp"' },
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }), { status: 400, headers: JSON_HEADERS });
  }

  const db = adminClient();
  const deps: McpDeps = {
    async policy(tool, args) {
      if (tool === "query_records") {
        const { data: profile } = await db.rpc("agent_profile_by_id", { p_id: claims.sub });
        if (!["director", "usm_admin"].includes(profile?.role)) return { error: "Director access required" };
      }
      const { data, error } = await db.rpc("agent_tool", { p_actor: claims.sub, p_run: claims.rid, p_tool: tool === "search_docs" ? "search_brain" : tool, p_args: args });
      if (error) throw new Error(error.message);
      return (data ?? {}) as Record<string, unknown>;
    },
    external,
  };

  const out = await handleRpc(body, deps);
  if (out === null) return new Response(null, { status: 202 });
  return new Response(JSON.stringify(out), { headers: JSON_HEADERS });
});
