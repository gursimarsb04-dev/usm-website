// Hand-off from the Slack bot to the Managed Agents runtime (usm-agent).
//
// Off unless the function secret AGENT_RUNTIME is "managed". Even then, usm-agent decides per channel
// (agent_configs), per budget (80%: legacy, 100%: stop) and per person (Slack user linked to a portal
// profile); anything it declines, and any error or slow answer, comes back as "legacy" and the bot
// answers exactly as before.

import { adminKey } from "./brain.ts";

export type Route = "legacy" | "agent" | "stopped";

export interface HandOffInput {
  channel: string;
  threadTs: string;
  ts: string;
  slackUser: string;
  question: string;
}

export const STOPPED_NOTE = "I've hit this month's AI budget, so I can't answer new questions right now. " +
  "A director can raise it in the portal (Admin → Agent).";

export function agentRuntimeEnabled(value = Deno.env.get("AGENT_RUNTIME")): boolean {
  return (value ?? "").trim().toLowerCase() === "managed";
}

export async function handOff(
  input: HandOffInput,
  opts: { url?: string; key?: string; fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<Route> {
  const base = opts.url ?? Deno.env.get("SUPABASE_URL") ?? "";
  const key = opts.key ?? adminKey();
  if (!base || !key || !input.slackUser || !input.question) return "legacy";
  try {
    const res = await (opts.fetcher ?? fetch)(base.replace(/\/$/, "") + "/functions/v1/usm-agent", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });
    if (res.status === 202) return "agent";
    const body = await res.json().catch(() => ({}));
    if (res.status === 409 && body?.reason === "stopped") return "stopped";
    if (res.status !== 409) console.warn("usm-agent hand-off returned", res.status);
    return "legacy";
  } catch (e) {
    console.warn("usm-agent hand-off failed, answering the legacy way:", (e as Error).message);
    return "legacy";
  }
}
