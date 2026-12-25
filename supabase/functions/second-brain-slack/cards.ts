// Block Kit card builders for the USM Second Brain bot.
import { PUBLIC_PATHS, SITE_ORIGIN, WORKFLOW_LABEL, type CardOutput } from "./prompt.ts";
import { type Block, sectionBlocks } from "./slack.ts";
import type { SourceRef } from "./store.ts";
import { DIRECTOR_TO_CONFIRM, hasConfirmGaps, toSlackMrkdwn, truncate, type Workflow } from "./text.ts";

export type ActionId = "save_to_brain" | "shorten_250" | "approve_staged_update" | "flag_outdated" | "save_ad_queue";

interface ButtonSpec {
  action: ActionId;
  text: string;
  style?: "primary" | "danger";
}

const BUTTONS: Record<Workflow, ButtonSpec[]> = {
  grants: [
    { action: "save_to_brain", text: "💾 Save Draft", style: "primary" },
    { action: "shorten_250", text: "✂️ Shorten to 250 Words" },
    { action: "flag_outdated", text: "🚩 Flag Outdated" },
  ],
  ads: [
    { action: "save_ad_queue", text: "📥 Save to Ad Queue", style: "primary" },
    { action: "save_to_brain", text: "🧠 Save to Second Brain" },
  ],
  website: [
    { action: "approve_staged_update", text: "✅ Approve & Queue", style: "primary" },
    { action: "flag_outdated", text: "🚩 Flag Outdated" },
  ],
  event: [
    { action: "approve_staged_update", text: "✅ Approve & Queue", style: "primary" },
    { action: "save_to_brain", text: "🧠 Save to Second Brain" },
    { action: "shorten_250", text: "✂️ Shorten to 250 Words" },
  ],
  answer: [
    { action: "save_to_brain", text: "🧠 Save to Second Brain" },
    { action: "flag_outdated", text: "🚩 Flag Outdated" },
  ],
};

export function actionsBlock(workflow: Workflow, outputId: string, only?: ActionId[]): Block | null {
  const specs = BUTTONS[workflow].filter((b) => !only || only.includes(b.action));
  if (!specs.length) return null;
  return {
    type: "actions",
    block_id: "sb_actions",
    elements: specs.map((b) => {
      const el: Block = { type: "button", action_id: b.action, text: { type: "plain_text", text: b.text, emoji: true }, value: outputId };
      if (b.style) el.style = b.style;
      return el;
    }),
  };
}

function header(text: string): Block {
  return { type: "header", text: { type: "plain_text", text: truncate(text, 150), emoji: true } };
}

function sourceLink(s: SourceRef): string {
  const t = truncate(s.title.replace(/[<>|]/g, " "), 60);
  const marker = s.trust_level === "braindump"
    ? " (unverified)"
    : s.trust_level === "google_live"
    ? " (live Drive)"
    : s.trust_level === "web"
    ? " (web)"
    : s.currency !== "Current"
    ? " (" + s.currency + ")"
    : "";
  return "[" + s.n + "] " + (s.url ? "<" + s.url + "|" + t + ">" : t) + marker;
}

export function trustStatus(sources: SourceRef[], contentNeedsConfirm: boolean): { ok: boolean; label: string } {
  if (!sources.length) return { ok: false, label: "⚠️ No Second Brain source found · Contains " + DIRECTOR_TO_CONFIRM + " items" };
  if (sources.some((s) => s.trust_level === "web")) return { ok: false, label: "⚠️ Includes live web results · verify deadlines and amounts on the funder's site" + (contentNeedsConfirm ? " · Contains " + DIRECTOR_TO_CONFIRM + " items" : "") };
  // Live Google Sheets/Drive reads are USM's own records, read at answer time: treated like verified.
  // Web pages are third-party and keep the card at "check before use".
  const allVetted = sources.every((s) =>
    s.trust_level === "google_live" || ((s.trust_level === "verified" || s.trust_level === "reviewed") && s.currency === "Current")
  );
  if (allVetted && !contentNeedsConfirm) return { ok: true, label: "✅ Verified (Current)" };
  if (!allVetted) return { ok: false, label: "⚠️ Uses unverified or non-Current sources · Contains " + DIRECTOR_TO_CONFIRM + " items" };
  return { ok: false, label: "⚠️ Contains " + DIRECTOR_TO_CONFIRM + " items" };
}

export function footerBlock(sources: SourceRef[], trustLabel: string, extra?: string): Block {
  const shown = sources.slice(0, 5).map(sourceLink);
  const more = sources.length > 5 ? " +" + (sources.length - 5) + " more" : "";
  const elements: Block[] = [
    { type: "mrkdwn", text: truncate("*Sources:* " + (shown.length ? shown.join(" · ") + more : "none"), 2900) },
    { type: "mrkdwn", text: "*Trust:* " + trustLabel + (extra ? " · " + extra : "") },
  ];
  return { type: "context", block_id: "sb_footer", elements };
}

function charBadge(s: string, max: number): string {
  const n = [...s].length;
  return n <= max ? "`" + n + "/" + max + "`" : "`" + n + "/" + max + "` ⚠️ over limit, trim";
}

function landingUrl(raw: string): { url: string; known: boolean } {
  let path = raw.trim();
  if (path.startsWith(SITE_ORIGIN)) path = path.slice(SITE_ORIGIN.length) || "/";
  if (!path.startsWith("/")) path = "/" + path.replace(/^https?:\/\/[^/]+/, "");
  path = path.replace(/\/+$/, "") || "/";
  return { url: SITE_ORIGIN + (path === "/" ? "" : path), known: PUBLIC_PATHS.includes(path) };
}

/** Ad table rendered by code, so character counts are exact rather than model estimates. */
export function renderAdSet(ad: CardOutput["ad_set"]): { text: string; problems: number } {
  let problems = 0;
  const lines: string[] = [];
  if (ad.campaign_theme) lines.push("*Campaign theme:* " + ad.campaign_theme);
  if (ad.landing_page) {
    const lp = landingUrl(ad.landing_page);
    if (!lp.known) problems++;
    lines.push("*Landing page:* <" + lp.url + "|" + lp.url.replace("https://", "") + ">" + (lp.known ? "" : " ⚠️ not a known site page " + DIRECTOR_TO_CONFIRM));
  }
  lines.push("", "*Headlines* (max 30 characters)");
  ad.headlines.forEach((h, i) => {
    if ([...h].length > 30) problems++;
    lines.push((i + 1) + ". " + h + "  " + charBadge(h, 30));
  });
  lines.push("", "*Descriptions* (max 90 characters)");
  ad.descriptions.forEach((d, i) => {
    if ([...d].length > 90) problems++;
    lines.push((i + 1) + ". " + d + "  " + charBadge(d, 90));
  });
  if (ad.keywords.length) {
    lines.push("", "*Keywords* (non-branded, high-intent)");
    lines.push(ad.keywords.map((k) => {
      const single = k.trim().split(/\s+/).length < 2;
      if (single) problems++;
      return "`" + k + "`" + (single ? " ⚠️ single-word keywords break Ad Grants policy" : "");
    }).join(" · "));
  }
  if (ad.negative_keywords.length) lines.push("", "*Negative keywords:* " + ad.negative_keywords.map((k) => "`" + k + "`").join(" · "));
  return { text: lines.join("\n"), problems };
}

function quote(text: string): string {
  return text.split("\n").map((l) => "> " + l).join("\n");
}

export interface BuiltCard {
  blocks: Block[];
  /** Full content as stored in second_brain_saved_outputs and used for Save / Shorten. */
  content: string;
  needsConfirm: boolean;
  trustLabel: string;
}

export function buildCard(card: CardOutput, sources: SourceRef[], outputId: string | null): BuiltCard {
  const blocks: Block[] = [header((card.workflow === "answer" ? "" : WORKFLOW_LABEL[card.workflow] + ": ") + card.title)];
  const contentParts: string[] = [];
  let problems = 0;

  if (card.workflow === "website") {
    const wc = card.website_change;
    const lp = landingUrl(wc.target_page || "/");
    blocks.push({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "*Target page*\n<" + lp.url + "|" + lp.url.replace("https://www.", "") + ">" + (lp.known ? "" : " ⚠️") },
        { type: "mrkdwn", text: "*Section*\n" + truncate(wc.target_section || DIRECTOR_TO_CONFIRM, 1900) },
      ],
    });
    if (wc.change_summary) blocks.push(...sectionBlocks("*Change*\n" + toSlackMrkdwn(wc.change_summary)));
    blocks.push(...sectionBlocks("*Current copy*\n" + quote(toSlackMrkdwn(wc.current_copy || "[Director to confirm current copy]"))));
    blocks.push(...sectionBlocks("*Proposed copy*\n" + toSlackMrkdwn(wc.proposed_copy || DIRECTOR_TO_CONFIRM)));
    const flags = [...wc.review_flags];
    if (hasConfirmGaps(wc.proposed_copy) && !flags.some((f) => /director to confirm/i.test(f))) flags.push("Contains " + DIRECTOR_TO_CONFIRM + " items");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: "*Review flags*\n" + (flags.length ? flags.map((f) => "• " + f).join("\n") : "• None raised. A director still approves before anything ships.") } });
    blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: "Staged only. <https://www.unitedsikhmovement.org/portal/review|Review the proposed change>." }] });
    contentParts.push(
      "Website change: " + lp.url + " / " + (wc.target_section || "?"),
      "Change: " + wc.change_summary,
      "Current copy:\n" + (wc.current_copy || "[Director to confirm current copy]"),
      "Proposed copy:\n" + wc.proposed_copy,
      "Review flags: " + (flags.join("; ") || "none"),
    );
    if (card.body) {
      blocks.push(...sectionBlocks(toSlackMrkdwn(card.body)));
      contentParts.push("Notes: " + card.body);
    }
  } else if (card.workflow === "ads") {
    const ad = renderAdSet(card.ad_set);
    problems += ad.problems;
    blocks.push(...sectionBlocks(ad.text));
    contentParts.push(ad.text.replace(/ {2}`\d+\/\d+`( ⚠️ over limit, trim)?/g, ""));
    if (card.body) {
      blocks.push({ type: "divider" });
      blocks.push(...sectionBlocks(toSlackMrkdwn(card.body)));
      contentParts.push(card.body);
    }
  } else {
    const body = toSlackMrkdwn(card.body || "I could not find this in the Second Brain. " + DIRECTOR_TO_CONFIRM);
    blocks.push(...sectionBlocks(body));
    contentParts.push(card.body);
  }

  const content = contentParts.filter(Boolean).join("\n\n");
  const needsConfirm = card.needs_director_confirmation || hasConfirmGaps(content) || problems > 0;
  const trust = trustStatus(sources, needsConfirm);
  blocks.push({ type: "divider" });
  if (outputId) {
    const a = actionsBlock(card.workflow, outputId);
    if (a) blocks.push(a);
  }
  blocks.push(footerBlock(sources, trust.label));
  return { blocks, content, needsConfirm, trustLabel: trust.label };
}

/** Card for a 250-word version (posted as a new message in the thread). */
export function buildShortCard(title: string, body: string, words: number, sources: SourceRef[], outputId: string | null, workflow: Workflow): Block[] {
  const blocks: Block[] = [header("250-word version: " + title), ...sectionBlocks(toSlackMrkdwn(body)), { type: "divider" }];
  if (outputId) {
    const only: ActionId[] = workflow === "ads" ? ["save_to_brain"] : ["save_to_brain", "flag_outdated"];
    const a = actionsBlock(workflow === "event" ? "answer" : workflow, outputId, only);
    if (a) blocks.push(a);
  }
  const trust = trustStatus(sources, hasConfirmGaps(body));
  blocks.push(footerBlock(sources, trust.label, "*Word count:* " + words + "/250"));
  return blocks;
}

/**
 * After a button click: drop the clicked button (and the actions block if it is empty)
 * and add a status line ("Saved to Second Brain by @user") above the footer.
 */
export function updateCardBlocks(blocks: Block[], clicked: ActionId, statusLine: string, removeButtons: ActionId[] = [clicked]): Block[] {
  const out: Block[] = [];
  let statusLines: string[] = [];
  for (const b of blocks) {
    if (b.block_id === "sb_status") {
      statusLines = (b.elements ?? []).map((e: Block) => e.text).filter(Boolean);
      continue;
    }
    if (b.type === "actions") {
      const elements = (b.elements ?? []).filter((e: Block) => !removeButtons.includes(e.action_id));
      if (elements.length) out.push({ ...b, elements });
      continue;
    }
    out.push(b);
  }
  statusLines.push(statusLine);
  const status: Block = { type: "context", block_id: "sb_status", elements: statusLines.slice(-5).map((t) => ({ type: "mrkdwn", text: t })) };
  const footerIdx = out.findIndex((b) => b.block_id === "sb_footer");
  if (footerIdx >= 0) out.splice(footerIdx, 0, status);
  else out.push(status);
  return out;
}

export function helpCard(): Block[] {
  const ex = (s: string) => "• `@USM Second Brain " + s + "`";
  return [
    header("USM Second Brain: what I can do"),
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: "I answer from USM's Second Brain (verified, Current docs first) and draft ready-to-use work. " +
          "Mention me once; after that, just reply in the thread and I'll follow along. Anything I can't confirm is marked *[Director to confirm]*.",
      },
    },
    { type: "divider" },
    { type: "section", text: { type: "mrkdwn", text: "*1. 📝 Grants*\nDraft Zero templates, answers to grant prompts, USM boilerplate.\n" + ex("give me a draft zero template") + "\n" + ex("answer this grant prompt in 300 words: Describe your organization's mission and impact") + "\n_Buttons: Save Draft · Shorten to 250 Words · Flag Outdated_" } },
    { type: "section", text: { type: "mrkdwn", text: "*2. 📣 Google Ad Grants*\nResponsive search ads with exact character counts, non-branded keywords and a real landing page.\n" + ex("write Google Ad Grants ads for our SSA support program") + "\n_Buttons: Save to Ad Queue · Save to Second Brain_" } },
    { type: "section", text: { type: "mrkdwn", text: "*3. 🌐 Website Changes (safe staging)*\nDescribe an edit in plain English and get a preview card. Nothing goes live.\n" + ex("update the About page intro to mention our campus partnerships") + "\n_Buttons: Approve & Queue · Flag Outdated_" } },
    { type: "section", text: { type: "mrkdwn", text: "*4. 📅 Event Planning*\nAn event idea becomes a full pack: concept, timeline and SOP gates, website listing, email blast, Instagram + LinkedIn posts.\n" + ex("event idea: a spring career mixer for Sikh college students in the Bay Area") + "\n_Buttons: Approve & Queue · Save to Second Brain · Shorten to 250 Words_" } },
    { type: "divider" },
    { type: "section", text: { type: "mrkdwn", text: "*Also:* ask any question (" + "`@USM Second Brain what are our current programs?`" + "). Drop notes or .txt/.md/.pdf files in #braindump and I'll file them as unverified braindumps." } },
    { type: "context", block_id: "sb_footer", elements: [{ type: "mrkdwn", text: "*Trust:* Every card ends with its sources and a trust status. Sikhi content is always flagged for director review." }] },
  ];
}

export function fileIngestCard(args: {
  filename: string;
  chunks: number;
  redactions: string;
  truncated: boolean;
  permalink: string;
}): Block[] {
  return [
    { type: "section", text: { type: "mrkdwn", text: "🧠 *Filed in the Second Brain:* " + args.filename.replace(/[<>|*_~`]/g, "") } },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: "*Chunks indexed*\n" + args.chunks + (args.truncated ? " (file was long; first part indexed)" : "") },
        { type: "mrkdwn", text: "*PII redacted*\n" + args.redactions },
      ],
    },
    {
      type: "context",
      block_id: "sb_footer",
      elements: [{ type: "mrkdwn", text: "*Trust:* ⚠️ Unverified braindump (a director reviews it before it counts as verified) · <" + args.permalink + "|original message>" }],
    },
  ];
}

export function fileSkippedCard(filename: string, reason: string): Block[] {
  return [{ type: "context", elements: [{ type: "mrkdwn", text: "⚠️ Could not file *" + filename.replace(/[<>|*_~`]/g, "") + "*: " + reason }] }];
}
