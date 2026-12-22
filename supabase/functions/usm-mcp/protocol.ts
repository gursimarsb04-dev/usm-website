// Minimal MCP server over Streamable HTTP (JSON responses, no server-initiated stream):
// initialize, ping, tools/list, tools/call. Pure: the database and the knowledge tools are injected,
// so the policy rules can be tested without a network.
//
// Rules enforced here, whatever the model asks:
//   - every tool call goes through deps.policy() first (agent_tool in SQL: policy, role, daily limit,
//     run-as-the-asker); write tools are answered only by it, so a write is always an approval row;
//   - external tools run only after the policy says {allowed: true};
//   - every text result is PII-redacted before it leaves.
import { redactPII } from "../second-brain-slack/pii.ts";
import { TOOL_BY_NAME, TOOLS } from "./catalog.ts";

export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const SERVER_INFO = { name: "usm-mcp", version: "1.0.0" };
const MAX_TEXT = 60_000;

export interface McpDeps {
  /** agent_tool(actor, run, tool, args) */
  policy(tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Runs a knowledge/Drive tool; only called after policy() allowed it. */
  external(tool: string, args: Record<string, unknown>): Promise<string>;
}

type Id = string | number | null;
interface RpcRequest {
  jsonrpc?: string;
  id?: Id;
  method?: string;
  params?: Record<string, unknown>;
}
export interface RpcResponse {
  jsonrpc: "2.0";
  id: Id;
  result?: unknown;
  error?: { code: number; message: string };
}

function textResult(text: string, isError = false) {
  const clean = redactPII(text).text;
  const out = clean.length > MAX_TEXT ? clean.slice(0, MAX_TEXT) + "\n…(truncated)" : clean;
  return { content: [{ type: "text", text: out }], isError };
}

export async function callTool(name: string, args: Record<string, unknown>, deps: McpDeps) {
  const def = TOOL_BY_NAME.get(name);
  if (!def) return textResult("Unknown tool: " + name, true);
  let verdict: Record<string, unknown>;
  try {
    verdict = await deps.policy(name, args);
  } catch (e) {
    return textResult("Tool check failed: " + (e as Error).message, true);
  }
  if (typeof verdict.error === "string") return textResult(verdict.error, true);
  if (def.kind !== "external") return textResult(JSON.stringify(verdict, null, 1));
  if (verdict.allowed !== true) return textResult("Not allowed.", true);
  try {
    return textResult(await deps.external(name, args));
  } catch (e) {
    return textResult("Error: " + (e as Error).message.slice(0, 400), true);
  }
}

async function one(msg: RpcRequest, deps: McpDeps): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return isNotification ? null : { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid request" } };
  }
  if (msg.method.startsWith("notifications/")) return null;
  const reply = (result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return reply({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: "USM tools. Reads show only what the asking person may see. Write tools only propose: " +
          "each creates an approval a director must accept. Contact details are never returned.",
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({
        tools: TOOLS.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: t.kind !== "write", destructiveHint: false, openWorldHint: t.kind === "external" },
        })),
      });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const rawArgs = msg.params?.arguments;
      const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : {};
      return reply(await callTool(name, args, deps));
    }
    default:
      return isNotification ? null : { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + msg.method } };
  }
}

/** One message or a batch. Returns null when there is nothing to send back (notifications only). */
export async function handleRpc(body: unknown, deps: McpDeps): Promise<RpcResponse | RpcResponse[] | null> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => one(m as RpcRequest, deps)))).filter((r): r is RpcResponse => r !== null);
    return out.length ? out : null;
  }
  if (!body || typeof body !== "object") return { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } };
  return await one(body as RpcRequest, deps);
}
