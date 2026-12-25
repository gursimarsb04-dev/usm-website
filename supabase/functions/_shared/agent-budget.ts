// Budget and cost helpers for the agent runtime (pure; used by usm-agent, the Slack router and the
// cost-spike script).

export type BudgetMode = "normal" | "fallback" | "stopped";

export interface BudgetState {
  scope?: string;
  runtime: "legacy" | "managed";
  mode: BudgetMode;
  model?: string;
  effort?: string;
  agent_id?: string | null;
  environment_id?: string | null;
  spent_cents?: number;
  cap_cents?: number;
  per_run_cents?: number;
  pct?: number;
}

/** Same thresholds as agent_budget_state() in SQL. */
export function budgetMode(spentCents: number, capCents: number, fallbackPct = 80, stopPct = 100): BudgetMode {
  if (!(capCents > 0)) return "stopped";
  const pct = (100 * spentCents) / capCents;
  if (pct >= stopPct) return "stopped";
  if (pct >= fallbackPct) return "fallback";
  return "normal";
}

/**
 * The hard cap for one turn of a Managed Agents session, in cents: the per-run cap, never more than
 * what is left this month. Sessions are budgeted cumulatively, so the turn's cap is added to what
 * the session has already spent. Returns null when nothing is left.
 */
export function sessionCapCents(state: BudgetState, sessionSpentCents: number): number | null {
  const perRun = state.per_run_cents ?? 100;
  const left = Math.max(0, (state.cap_cents ?? 0) - (state.spent_cents ?? 0));
  const turn = Math.min(perRun, left);
  if (turn < 1) return null;
  return Math.ceil(sessionSpentCents) + Math.floor(turn);
}

/** List prices in USD per million tokens (input, output). Cache reads are 10% of input. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Estimated list cost of one Messages API call, in cents. Unknown models price as Opus. */
export function estimateCostCents(model: string, u: TokenUsage): number {
  const p = PRICES[model] ?? PRICES["claude-opus-5-6"];
  const dollars = ((u.input_tokens ?? 0) * p.input +
    (u.cache_creation_input_tokens ?? 0) * p.input * 1.25 +
    (u.cache_read_input_tokens ?? 0) * p.input * 0.1 +
    (u.output_tokens ?? 0) * p.output) / 1_000_000;
  return Math.round(dollars * 100 * 100) / 100;
}

/** "1234" (minor units, from the Managed Agents usage object) -> 1234 cents. */
export function centsFromAmount(a: { amount?: string | null } | null | undefined): number {
  const n = Number(a?.amount ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// ── Zero-invention check (parity script and tests) ─────────────────────────
// Every figure in an answer has to appear in what the tools returned. Years, list numbering,
// citation markers [1] and the [Director to confirm] marker are ignored.
const FIGURE = /(?<![\w.])(\$?\d[\d,]*(?:\.\d+)?%?)(?![\w])/g;

function norm(n: string): string {
  return n.replace(/[$,%]/g, "").replace(/\.0+$/, "");
}

/**
 * Figures in `answer` that `evidence` does not contain. Years, citation markers and list numbers are
 * ignored. Single digits are ignored in prose unless `strict` (digests and summaries, where a "7" is
 * a real count).
 */
export function inventedFigures(answer: string, evidence: string, strict = false): string[] {
  const cleaned = answer.replace(/\[\d+\]/g, " ").replace(/^\s*\d+[.)]\s/gm, " ");
  const have = new Set<string>();
  for (const m of evidence.matchAll(FIGURE)) have.add(norm(m[1]));
  const out = new Set<string>();
  for (const m of cleaned.matchAll(FIGURE)) {
    const raw = m[1];
    const v = norm(raw);
    if (/^(19|20)\d\d$/.test(v)) continue; // years
    if (!strict && v.length <= 1 && !raw.includes("$") && !raw.includes("%")) continue; // "1", "2" in prose
    if (!have.has(v)) out.add(raw);
  }
  return [...out];
}
