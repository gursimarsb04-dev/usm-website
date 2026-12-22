// Slack blocks for an agent answer. Text is PII-redacted again here (belt and braces), converted to
// Slack mrkdwn and split under Slack's section limit. No buttons: the legacy block_actions are for
// legacy cards only, so nothing about them changes.
import { redactPII } from "../second-brain-slack/pii.ts";
import type { Block } from "../second-brain-slack/slack.ts";
import { splitForBlocks, toSlackMrkdwn } from "../second-brain-slack/text.ts";
import type { TurnResult } from "./run.ts";

export function agentBlocks(
  r: Pick<TurnResult, "status" | "text" | "toolCalls">,
  approvals: number,
  siteUrl: string | null,
  /** Slugs of dashboards the agent drafted in this run: linked for preview before approval. */
  dashboards: string[] = [],
): Block[] {
  const body = r.text
    ? toSlackMrkdwn(redactPII(r.text).text)
    : r.status === "timeout"
    ? "This is taking longer than I can wait in Slack. Ask again, or narrow the question."
    : r.status === "stopped"
    ? "I've hit this month's agent budget. A director can raise it in the portal (Admin → Agent)."
    : "Something went wrong answering that. Try again in a minute.";

  const blocks: Block[] = splitForBlocks(body).map((t) => ({ type: "section", text: { type: "mrkdwn", text: t } }));
  const site = siteUrl ? siteUrl.replace(/\/$/, "") : null;
  const slugs = dashboards.filter((d) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d)).slice(0, 5);
  if (slugs.length) {
    const links = slugs.map((d) => site ? "<" + site + "/portal/d/" + d + "?preview=1|Preview " + d + ">" : "/portal/d/" + d + "?preview=1");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: "*Draft dashboard" + (slugs.length > 1 ? "s" : "") + "*: " + links.join(" · ") + " (visible to you and directors until approved)" } });
  }
  const notes = ["USM agent", r.toolCalls.length + " tool call" + (r.toolCalls.length === 1 ? "" : "s")];
  if (approvals > 0) {
    const review = siteUrl ? "<" + siteUrl.replace(/\/$/, "") + "/portal/review|Review queue>" : "the portal Review queue";
    notes.push(approvals + " proposed change" + (approvals === 1 ? "" : "s") + " waiting in " + review + " (nothing changes until a director approves)");
  }
  blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: notes.join(" · ") }] });
  return blocks;
}

export function fallbackText(r: Pick<TurnResult, "text" | "status">): string {
  return (r.text || (r.status === "done" ? "Answer" : "USM agent")).slice(0, 300);
}
