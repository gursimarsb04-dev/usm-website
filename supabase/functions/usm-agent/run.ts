// One agent turn on Managed Agents. Pure orchestration: the Anthropic calls (AgentApi) and the
// database (AgentDb) are injected, so the whole flow is tested with mocks.
//
//   precheck()  cheap and synchronous for the Slack handler: is this channel on the managed runtime,
//               is there budget, is the Slack user linked to a portal profile? Anything but "go"
//               sends the question down the legacy path.
//   execute()   mints the run token, puts it in the session's vault, sets the session's hard budget
//               for this turn, sends the question, reads the event stream until the turn ends, and
//               records cost from the session's list cost.
import { type BudgetState, sessionCapCents } from "../_shared/agent-budget.ts";
import { redactPII } from "../second-brain-slack/pii.ts";

export interface AgentEvent {
  type: string;
  id?: string;
  // deno-lint-ignore no-explicit-any
  content?: any[];
  name?: string;
  evaluated_permission?: string;
  stop_reason?: { type: string } | null;
  // deno-lint-ignore no-explicit-any
  error?: any;
}

export interface AgentApi {
  createVault(displayName: string): Promise<string>;
  createCredential(vaultId: string, mcpUrl: string, token: string): Promise<string>;
  updateCredential(vaultId: string, credentialId: string, token: string): Promise<void>;
  createSession(a: { agentId: string; environmentId: string; vaultId: string; capCents: number; title: string; metadata: Record<string, string> }): Promise<string>;
  setBudget(sessionId: string, capCents: number): Promise<void>;
  stream(sessionId: string): Promise<AsyncIterable<AgentEvent>>;
  sendMessage(sessionId: string, text: string): Promise<void>;
  deny(sessionId: string, toolUseId: string, why: string): Promise<void>;
  /** usage.list_cost of the whole session, cents. */
  sessionCostCents(sessionId: string): Promise<number>;
}

export interface SessionRow {
  id: string;
  anthropic_session_id: string | null;
  vault_id: string | null;
  credential_id: string | null;
  list_cost_cents: number;
}

export interface Profile {
  id: string;
  role: string;
  name?: string | null;
}

export interface AgentDb {
  budget(scope: string): Promise<BudgetState>;
  profileForSlack(slackUser: string): Promise<Profile | null>;
  profileById(id: string): Promise<Profile | null>;
  /** agent_configs.routine_profile_id for the scope (whose permissions scheduled posts use). */
  routineProfileId(scope: string): Promise<string | null>;
  findSession(channel: string, threadTs: string): Promise<SessionRow | null>;
  createSession(row: { channel: string; thread_ts: string; profile_id: string }): Promise<SessionRow>;
  updateSession(id: string, patch: Partial<SessionRow>): Promise<void>;
  startRun(row: Record<string, unknown>): Promise<string>;
  finishRun(id: string, patch: Record<string, unknown>): Promise<void>;
}

export interface TurnInput {
  channel: string;
  threadTs: string;
  /** Slack asker (Slack path). */
  slackUser?: string;
  /** Portal asker, already authenticated by the web app (portal path). */
  profileId?: string;
  /** Scheduled post: runs as agent_configs.routine_profile_id. */
  routine?: boolean;
  question: string;
  /** Portal path: highest answer-model tier for this request ("simple" | "standard" | "complex"). */
  maxTier?: string;
}

export type Precheck =
  | { go: true; state: BudgetState; profile: Profile }
  | { go: false; reason: "not_managed" | "not_configured" | "fallback" | "stopped" | "unmapped" };

export async function precheck(input: TurnInput, db: AgentDb): Promise<Precheck> {
  const state = await db.budget("channel:" + input.channel);
  if (state.runtime !== "managed") return { go: false, reason: "not_managed" };
  if (!state.agent_id || !state.environment_id) return { go: false, reason: "not_configured" };
  if (state.mode === "stopped") return { go: false, reason: "stopped" };
  if (state.mode === "fallback") return { go: false, reason: "fallback" };
  let profile: Profile | null = null;
  if (input.routine) {
    const id = await db.routineProfileId("channel:" + input.channel);
    profile = id ? await db.profileById(id) : null;
  } else if (input.profileId) {
    profile = await db.profileById(input.profileId);
  } else if (input.slackUser) {
    profile = await db.profileForSlack(input.slackUser);
  }
  if (!profile) return { go: false, reason: "unmapped" };
  return { go: true, state, profile };
}

export interface TurnDeps {
  api: AgentApi;
  db: AgentDb;
  sign(claims: { sub: string; rid: string; exp: number }): Promise<string>;
  mcpUrl: string;
  now?: () => number;
  /** Wall-clock limit for reading the stream (the Edge Function itself is killed later). */
  timeoutMs?: number;
  /** agent_runs.trigger; defaults to 'slack'. */
  trigger?: "slack" | "portal" | "routine" | "spike";
}

export interface TurnResult {
  status: "done" | "error" | "stopped" | "timeout";
  runId: string;
  text: string;
  /** Raw tool results seen in the stream (for the cost spike's invented-figure check). */
  evidence: string[];
  toolCalls: string[];
  costCents: number;
  stopReason?: string;
  error?: string;
}

const TOKEN_TTL_S = 2 * 60 * 60;

async function nextWithin<T>(it: AsyncIterator<T>, ms: number): Promise<IteratorResult<T> | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<"timeout">((res) => (timer = setTimeout(() => res("timeout"), Math.max(0, ms))));
  try {
    return await Promise.race([it.next(), t]);
  } finally {
    clearTimeout(timer);
  }
}

export async function execute(input: TurnInput, go: { state: BudgetState; profile: Profile }, deps: TurnDeps): Promise<TurnResult> {
  const now = deps.now ?? Date.now;
  const started = now();
  const { api, db, state, profile } = { ...deps, ...go };
  const question = redactPII(input.question).text.slice(0, 4000);

  const runId = await db.startRun({
    trigger: deps.trigger ?? "slack",
    runtime: "managed",
    profile_id: profile.id,
    slack_user: input.slackUser ?? null,
    channel: input.channel,
    thread_ts: input.threadTs,
    model: state.model ?? null,
    question,
  });
  const result: TurnResult = { status: "error", runId, text: "", evidence: [], toolCalls: [], costCents: 0 };

  let session: SessionRow | null = null;
  try {
    const token = await deps.sign({ sub: profile.id, rid: runId, exp: Math.floor(now() / 1000) + TOKEN_TTL_S });
    session = await db.findSession(input.channel, input.threadTs) ??
      await db.createSession({ channel: input.channel, thread_ts: input.threadTs, profile_id: profile.id });

    const cap = sessionCapCents(state, session.list_cost_cents);
    if (cap === null) {
      result.status = "stopped";
      result.text = "The agent's budget for this month is used up.";
      return result;
    }

    if (!session.anthropic_session_id) {
      const vaultId = session.vault_id ?? await api.createVault("usm-run " + session.id);
      const credentialId = await api.createCredential(vaultId, deps.mcpUrl, token);
      const sid = await api.createSession({
        agentId: state.agent_id!,
        environmentId: state.environment_id!,
        vaultId,
        capCents: cap,
        title: "Slack " + input.channel + " " + input.threadTs,
        metadata: { channel: input.channel, thread_ts: input.threadTs, agent_session: session.id },
      });
      session = { ...session, anthropic_session_id: sid, vault_id: vaultId, credential_id: credentialId };
      await db.updateSession(session.id, { anthropic_session_id: sid, vault_id: vaultId, credential_id: credentialId });
    } else {
      // Same thread, new question: fresh token (new run id) and a new cap for this turn.
      await api.updateCredential(session.vault_id!, session.credential_id!, token);
      await api.setBudget(session.anthropic_session_id, cap);
    }
    const sid = session.anthropic_session_id!;

    // Stream first, then send, so no early event is missed.
    const stream = await api.stream(sid);
    const it = stream[Symbol.asyncIterator]();
    await api.sendMessage(sid, question);

    const texts: string[] = [];
    const deadline = started + (deps.timeoutMs ?? 130_000);
    loop: while (true) {
      const r = await nextWithin(it, deadline - now());
      if (r === "timeout") {
        result.status = "timeout";
        break;
      }
      if (r.done) break;
      const ev = r.value;
      switch (ev.type) {
        case "agent.message":
          for (const b of ev.content ?? []) if (b?.type === "text" && typeof b.text === "string") texts.push(b.text);
          break;
        case "agent.mcp_tool_use":
        case "agent.tool_use":
        case "agent.custom_tool_use":
          result.toolCalls.push(ev.name ?? ev.type);
          // usm-mcp enforces policy itself; anything that still asks a human is denied (nobody is watching).
          if (ev.evaluated_permission === "ask" && ev.id) await api.deny(sid, ev.id, "No one is available to approve tool calls here.");
          break;
        case "agent.mcp_tool_result":
        case "agent.tool_result":
          for (const b of ev.content ?? []) if (b?.type === "text" && typeof b.text === "string") result.evidence.push(b.text.slice(0, 20_000));
          break;
        case "session.error":
          result.error = String(ev.error?.message ?? ev.error?.type ?? "session error").slice(0, 500);
          break;
        case "session.status_idle":
          if (ev.stop_reason?.type === "requires_action") continue;
          result.stopReason = ev.stop_reason?.type;
          result.status = ev.stop_reason?.type === "budget_reached" ? "stopped" : ev.stop_reason?.type === "end_turn" ? "done" : "error";
          break loop;
        case "session.status_terminated":
          result.stopReason = "terminated";
          result.status = texts.length ? "done" : "error";
          break loop;
      }
    }
    try {
      await it.return?.();
    } catch { /* stream already closed */ }

    result.text = redactPII(texts.join("\n\n").trim()).text;
    if (result.status === "done" && !result.text) result.status = "error";
  } catch (e) {
    result.status = "error";
    result.error = (e as Error).message.slice(0, 500);
  } finally {
    if (session?.anthropic_session_id) {
      try {
        const total = await api.sessionCostCents(session.anthropic_session_id);
        result.costCents = Math.max(0, total - session.list_cost_cents);
        await db.updateSession(session.id, { list_cost_cents: total });
      } catch (e) {
        console.warn("could not read session cost:", (e as Error).message);
      }
    }
    await db.finishRun(runId, {
      status: result.status,
      answer_preview: result.text.slice(0, 1000),
      cost_cents: result.costCents,
      latency_ms: now() - started,
      error: result.error ?? null,
      finished_at: new Date(now()).toISOString(),
    });
  }
  return result;
}
