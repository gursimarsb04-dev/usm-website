// Pure helpers for usm-summaries (tested in tests/usm-summaries_test.ts).
import { inventedFigures } from "../_shared/agent-budget.ts";
import { redactPII } from "../second-brain-slack/pii.ts";

export const SUMMARY_SYSTEM = `You write the "What we know" line for one record in a nonprofit's CRM (United Sikh Movement).
Use ONLY the JSON you are given: the record's own fields, its links and its timeline. Never add facts, numbers, dates or names that are not in it.
Write 2-4 plain sentences: who or what this is to USM, the latest contact and what happened, and the next step if one is set.
If the record has almost nothing, say so in one sentence. No contact details, no donation amounts, no speculation, no headings.`;

export async function inputHash(input: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type Checked = { ok: true; summary: string } | { ok: false; error: string };

/** Redact, trim, and refuse any summary with a figure the input does not contain. */
export function checkSummary(text: string, input: unknown): Checked {
  const s = redactPII(text.trim()).text.replace(/\s+\n/g, "\n").slice(0, 1200).trim();
  if (!s) return { ok: false, error: "empty summary" };
  const invented = inventedFigures(s, JSON.stringify(input), true);
  if (invented.length) return { ok: false, error: "figures not in the record: " + invented.join(", ") };
  return { ok: true, summary: s };
}

// Provider-wide failures say nothing about the current record. Leave the
// queue intact so the next scheduled run can resume after service recovers.
export function providerUnavailable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { status, message } = error as { status?: number; message?: string };
  return (typeof status === "number" && (status >= 500 || [401, 402, 403, 408, 429].includes(status))) ||
    /\bbilling(?:_error)?\b|credit balance|insufficient credits/i.test(message ?? "");
}

// Stop retrying unchanged inputs after four failures. A source edit resets
// the counter in migration 031. Do not write stale here: that resets retries.
export const SUMMARY_ATTEMPTS = 4;
export function summaryFailure(previousAttempts: number, error: string, now = Date.now()) {
  const delayHours = [1, 4, 24][previousAttempts] ?? 24;
  return {
    attempt_count: previousAttempts + 1,
    retry_after: new Date(now + delayHours * 3600000).toISOString(),
    error: error.slice(0, 300),
  };
}
