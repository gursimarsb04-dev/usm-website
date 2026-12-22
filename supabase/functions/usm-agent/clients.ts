// Real adapters for run.ts: the Managed Agents SDK and the Supabase tables/RPCs from 026_agent.sql.
// Kept apart from index.ts so scripts (agent-cost-spike) can reuse them without starting a server.
import type Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import { type BudgetState, centsFromAmount } from "../_shared/agent-budget.ts";
import { adminClient } from "../second-brain-slack/brain.ts";
import type { AgentApi, AgentDb, AgentEvent, SessionRow } from "./run.ts";

export function anthropicApi(client: Anthropic): AgentApi {
  const usd = (cents: number) => ({ amount: String(Math.max(1, Math.round(cents))), currency: "USD" as const });
  return {
    async createVault(displayName) {
      return (await client.beta.vaults.create({ display_name: displayName })).id;
    },
    async createCredential(vaultId, mcpUrl, token) {
      const c = await client.beta.vaults.credentials.create(vaultId, {
        display_name: "usm-mcp run token",
        auth: { type: "static_bearer", mcp_server_url: mcpUrl, token },
      });
      return c.id;
    },
    async updateCredential(vaultId, credentialId, token) {
      await client.beta.vaults.credentials.update(credentialId, { vault_id: vaultId, auth: { type: "static_bearer", token } });
    },
    async createSession(a) {
      const s = await client.beta.sessions.create({
        agent: a.agentId,
        environment_id: a.environmentId,
        vault_ids: [a.vaultId],
        budget: { type: "limit", max_list_cost: usd(a.capCents) },
        async_tools: { type: "enabled" },
        title: a.title,
        metadata: a.metadata,
      });
      return s.id;
    },
    async setBudget(sessionId, capCents) {
      await client.beta.sessions.update(sessionId, { budget: { type: "limit", max_list_cost: usd(capCents) } });
    },
    async stream(sessionId) {
      return (await client.beta.sessions.events.stream(sessionId)) as unknown as AsyncIterable<AgentEvent>;
    },
    async sendMessage(sessionId, text) {
      await client.beta.sessions.events.send(sessionId, { events: [{ type: "user.message", content: [{ type: "text", text }] }] });
    },
    async deny(sessionId, toolUseId, why) {
      await client.beta.sessions.events.send(sessionId, {
        events: [{ type: "user.tool_confirmation", tool_use_id: toolUseId, result: "deny", deny_message: why }],
      });
    },
    async sessionCostCents(sessionId) {
      const s = await client.beta.sessions.retrieve(sessionId);
      return centsFromAmount(s.usage?.list_cost ?? null);
    },
  };
}

export function supabaseDb(): AgentDb {
  const db = adminClient();
  const must = <T>(r: { data: T; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  return {
    async budget(scope) {
      return must(await db.rpc("agent_budget_state", { p_scope: scope })) as BudgetState;
    },
    async profileForSlack(user) {
      return must(await db.rpc("agent_profile_for_slack", { p_slack: user })) ?? null;
    },
    async profileById(id) {
      return must(await db.rpc("agent_profile_by_id", { p_id: id })) ?? null;
    },
    async routineProfileId(scope) {
      const rows = must(await db.from("agent_configs").select("scope, routine_profile_id").in("scope", ["default", scope])) as
        { scope: string; routine_profile_id: string | null }[];
      return (rows.find((r) => r.scope === scope) ?? rows.find((r) => r.scope === "default"))?.routine_profile_id ?? null;
    },
    async findSession(channel, threadTs) {
      return must(await db.from("agent_sessions").select("id, anthropic_session_id, vault_id, credential_id, list_cost_cents")
        .eq("channel", channel).eq("thread_ts", threadTs).maybeSingle()) as SessionRow | null;
    },
    async createSession(row) {
      return must(await db.from("agent_sessions").insert(row)
        .select("id, anthropic_session_id, vault_id, credential_id, list_cost_cents").single()) as SessionRow;
    },
    async updateSession(id, patch) {
      must(await db.from("agent_sessions").update({ ...patch, last_used_at: new Date().toISOString() }).eq("id", id));
    },
    async startRun(row) {
      return (must(await db.from("agent_runs").insert(row).select("id").single()) as { id: string }).id;
    },
    async finishRun(id, patch) {
      must(await db.from("agent_runs").update(patch).eq("id", id));
    },
  };
}
