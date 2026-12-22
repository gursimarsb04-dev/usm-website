// Scheduled posts written by the agent (Phase 4), used by second-brain-rhythms.
//
// Off unless AGENT_RUNTIME=managed and the job is listed in AGENT_ROUTINES (comma-separated).
// The rhythm still builds its usual templated message from metric_snapshots and the tables; the agent
// gets those same figures as FACTS and may add context from its tools. The agent's draft is used only
// if every figure in it appears in the facts or in a tool result it saw; otherwise, or on any error,
// the templated message is posted exactly as before. Nothing here posts: the rhythm keeps its dedup,
// run log and channel rules.
import { inventedFigures } from "./agent-budget.ts";
import { redactPII } from "../second-brain-slack/pii.ts";

// deno-lint-ignore no-explicit-any
type Block = Record<string, any>;

export const ROUTINE_PROMPTS: Record<string, string> = {
  leadership_pulse: "Write this week's ops digest for USM leadership: the three or four things that most need attention " +
    "(approvals waiting, data gaps, what changed), each with who can act on it. Short Slack bullets.",
  grants_deadline_countdown: "Write the grant deadline scan: what is due, how soon, its stage, and the next step for each. " +
    "Flag anything with no owner. Short Slack bullets.",
  grants_weekly_digest: "Write the weekly grants digest: pipeline by stage, deadlines in the next 30 days, and anything stuck. Short Slack bullets.",
  freshness_sweeper: "Write the data-gap report: which sources or records are stale or missing, why it matters, and who can fix each. " +
    "Use get_metric for the gap_* metrics. Short Slack bullets.",
};

export function routineEnabled(job: string, env: (k: string) => string | undefined = (k) => Deno.env.get(k)): boolean {
  if ((env("AGENT_RUNTIME") ?? "").trim().toLowerCase() !== "managed") return false;
  if (!ROUTINE_PROMPTS[job]) return false;
  return (env("AGENT_ROUTINES") ?? "").split(",").map((s) => s.trim()).includes(job);
}

/** Every text string inside Block Kit blocks, in order. */
export function blocksText(blocks: Block[]): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (typeof o.text === "string") out.push(o.text);
    for (const [k, x] of Object.entries(o)) if (k !== "text" || typeof x !== "string") walk(x);
  };
  walk(blocks);
  return out.join("\n");
}

export function routineQuestion(job: string, facts: string): string {
  return [
    ROUTINE_PROMPTS[job],
    "",
    "FACTS (USM's latest numbers, as the scheduled post would show them; every figure you write must appear here or in a tool result):",
    facts.slice(0, 12_000),
    "",
    "Counts and categories only: no personal names with contact details, no donor amounts. If a fact is missing, leave it out rather than guess.",
  ].join("\n");
}

export interface RoutineResult {
  text: string;
  blocks: Block[];
}

/** Ask usm-agent for the post. Returns null to mean "post the template". */
export async function agentRoutine(
  job: string,
  channel: string,
  runKey: string,
  msg: { text: string; blocks: Block[] },
  opts: { url?: string; key?: string; fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<RoutineResult | null> {
  const base = opts.url ?? Deno.env.get("SUPABASE_URL") ?? "";
  const key = opts.key ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!base || !key) return null;
  const facts = msg.text + "\n" + blocksText(msg.blocks);
  try {
    const res = await (opts.fetcher ?? fetch)(base.replace(/\/$/, "") + "/functions/v1/usm-agent", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "sync", trigger: "routine", routine: true, channel, threadTs: "routine:" + runKey, question: routineQuestion(job, facts) }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 125_000),
    });
    if (res.status !== 200) return null;
    const j = await res.json();
    const text = typeof j?.text === "string" ? redactPII(j.text).text.trim() : "";
    if (j?.status !== "done" || !text) return null;
    const evidence = facts + "\n" + (Array.isArray(j.evidence) ? j.evidence.join("\n") : "");
    const invented = inventedFigures(text, evidence, true);
    if (invented.length) {
      console.warn(`agent ${job} draft had figures not in the facts (${invented.join(", ")}); posting the template`);
      return null;
    }
    const chunks = text.match(/[\s\S]{1,2900}(?:\n|$)/g) ?? [text.slice(0, 2900)];
    return {
      text: text.slice(0, 300),
      blocks: [
        ...chunks.slice(0, 10).map((t) => ({ type: "section", text: { type: "mrkdwn", text: t.trim() } })),
        { type: "context", elements: [{ type: "mrkdwn", text: "Written by the USM agent from the latest numbers · every figure checked against them" }] },
      ],
    };
  } catch (e) {
    console.warn(`agent ${job} routine failed, posting the template:`, (e as Error).message);
    return null;
  }
}
