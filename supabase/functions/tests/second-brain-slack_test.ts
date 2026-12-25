// Unit tests for the pure parts of second-brain-slack (no network, no Supabase).
// Run from the repo root:
//   DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildCard, helpCard, renderAdSet, trustStatus, updateCardBlocks } from "../second-brain-slack/cards.ts";
import { redactPII } from "../second-brain-slack/pii.ts";
import type { CardOutput } from "../second-brain-slack/prompt.ts";
import type { SourceRef } from "../second-brain-slack/store.ts";
import {
  asksAboutHistory,
  chunkText,
  isHelpRequest,
  isReferential,
  routeWorkflow,
  SECTION_LIMIT,
  splitForBlocks,
  stripMentions,
  toSlackMrkdwn,
  wordCount,
} from "../second-brain-slack/text.ts";

Deno.test("splitForBlocks keeps every piece under Slack's limit and loses no text", () => {
  const para = "Sikh students lead campus seva and learning. ".repeat(40); // ~1,800 chars
  const long = [para, para, para, "x".repeat(7000), para].join("\n\n");
  const pieces = splitForBlocks(long);
  assert(pieces.length >= 5);
  for (const p of pieces) assert(p.length <= SECTION_LIMIT, "piece too long: " + p.length);
  const squash = (s: string) => s.replace(/\s+/g, "");
  assertEquals(squash(pieces.join("")), squash(long));
});

Deno.test("splitForBlocks prefers paragraph boundaries", () => {
  const a = "A".repeat(2000);
  const b = "B".repeat(2000);
  assertEquals(splitForBlocks(a + "\n\n" + b), [a, b]);
});

Deno.test("splitForBlocks closes and reopens code fences across pieces", () => {
  const code = "```\n" + Array.from({ length: 200 }, (_, i) => "line " + i + " of the email template").join("\n") + "\n```";
  const pieces = splitForBlocks(code);
  assert(pieces.length > 1);
  for (const p of pieces) assertEquals((p.match(/```/g) ?? []).length % 2, 0, "unbalanced fence in piece");
});

Deno.test("toSlackMrkdwn converts markdown the model may emit", () => {
  const out = toSlackMrkdwn("## Need Statement\n**Bold** and [site](https://www.unitedsikhmovement.org)\n- item");
  assertEquals(out, "*Need Statement*\n*Bold* and <https://www.unitedsikhmovement.org|site>\n• item");
});

Deno.test("redactPII removes all contact details but keeps EIN and grant budgets", () => {
  const r = redactPII(
    "Email jane.doe@gmail.com or call (916) 555-0123. Org: info@unitedsikhmovement.org. EIN 81-5233460. " +
      "She lives at 1234 Elm Street, Apt 5. The donor gave $5,000 last spring. Program budget: $12,000 for travel.",
  );
  assert(!r.text.includes("jane.doe@gmail.com"));
  assert(!r.text.includes("555-0123"));
  assert(!r.text.includes("1234 Elm Street"));
  assert(!r.text.includes("$5,000"));
  assert(!r.text.includes("info@unitedsikhmovement.org"));
  assertStringIncludes(r.text, "81-5233460");
  assertStringIncludes(r.text, "$12,000");
  assertEquals(r.kinds, { email: 2, phone: 1, address: 1, donor_amount: 1 });
});

Deno.test("chunkText splits at paragraph boundaries under the size", () => {
  const text = Array.from({ length: 10 }, (_, i) => "Paragraph " + i + " " + "word ".repeat(60)).join("\n\n");
  const chunks = chunkText(text, 1000);
  assert(chunks.length > 1);
  for (const c of chunks) assert(c.length <= 1001);
});

Deno.test("routing, referential and help detection", () => {
  assertEquals(routeWorkflow("Give me a draft zero template"), "grants");
  assertEquals(routeWorkflow("write Google Ad Grants ads for our SSA support program"), "ads");
  assertEquals(routeWorkflow("update the About page intro"), "website");
  assertEquals(routeWorkflow("event idea: a spring career mixer for Sikh college students"), "event");
  assertEquals(routeWorkflow("what are our current programs?"), null);
  assert(isReferential("Make me one"));
  assert(isReferential("shorten it"));
  assert(!isReferential("What is the full list of programs USM currently runs with campus SSAs across California this year?"));
  assert(isHelpRequest("help"));
  assert(isHelpRequest(stripMentions("<@U0BOT> help")));
  assert(!isHelpRequest("help me write a grant"));
  assert(asksAboutHistory("What was Sacramento Langar Seva historically?"));
  assert(!asksAboutHistory("What are our programs?"));
});

Deno.test("wordCount ignores Slack link URLs", () => {
  assertEquals(wordCount("Visit <https://www.unitedsikhmovement.org/programs|our programs> today."), 4);
});

Deno.test("renderAdSet counts characters exactly and flags policy problems", () => {
  const r = renderAdSet({
    campaign_theme: "SSA support",
    landing_page: "/programs",
    headlines: ["Support Sikh Student Groups", "This headline is definitely far too long for ads"],
    descriptions: ["Resources for campus Sikh Student Associations, from events to leadership support."],
    keywords: ["sikh student association", "sikh"],
    negative_keywords: ["jobs"],
  });
  assertStringIncludes(r.text, "Support Sikh Student Groups  `27/30`");
  assertStringIncludes(r.text, "over limit");
  assertStringIncludes(r.text, "single-word");
  assertStringIncludes(r.text, "https://www.unitedsikhmovement.org/programs");
  assertEquals(r.problems, 2);
});

const verified: SourceRef = { n: 1, source_id: "s1", title: "USM Nonprofit Master Narrative", url: "https://app.notion.com/p/abc", trust_level: "verified", currency: "Current" };
const braindump: SourceRef = { n: 2, source_id: "s2", title: "Slack braindump", url: null, trust_level: "braindump", currency: "Current" };

function card(over: Partial<CardOutput>): CardOutput {
  return {
    workflow: "grants",
    title: "Draft Zero: General Operating Support",
    body: "Org overview [1]. Students served: [Director to confirm].",
    sources_used: [1],
    needs_director_confirmation: true,
    website_change: { target_page: "", target_section: "", change_summary: "", current_copy: "", proposed_copy: "", review_flags: [] },
    ad_set: { campaign_theme: "", landing_page: "", headlines: [], descriptions: [], keywords: [], negative_keywords: [] },
    ...over,
  };
}

Deno.test("trust status reflects sources and confirmation gaps", () => {
  assertEquals(trustStatus([verified], false).label, "✅ Verified (Current)");
  assertStringIncludes(trustStatus([verified], true).label, "[Director to confirm]");
  assertStringIncludes(trustStatus([verified, braindump], false).label, "unverified");
  assertStringIncludes(trustStatus([], false).label, "No Second Brain source");
});

Deno.test("grant card has the grant buttons, footer and valid section sizes", () => {
  const long = card({ body: "Section text. ".repeat(900) });
  const built = buildCard(long, [verified], "00000000-0000-0000-0000-000000000001");
  const actions = built.blocks.find((b) => b.type === "actions")!;
  assertEquals(actions.elements.map((e: { action_id: string }) => e.action_id), ["save_to_brain", "shorten_250", "flag_outdated"]);
  assertEquals(actions.elements[0].text.text, "💾 Save Draft");
  assertEquals(built.blocks[built.blocks.length - 1].block_id, "sb_footer");
  for (const b of built.blocks) if (b.type === "section" && b.text) assert(b.text.text.length <= 3000);
  assert(built.blocks.length <= 50);
});

Deno.test("website card renders preview fields, staging notice and approve button", () => {
  const built = buildCard(
    card({
      workflow: "website",
      title: "About page intro update",
      body: "Verify the partnership count.",
      website_change: {
        target_page: "/about",
        target_section: "Intro",
        change_summary: "Mention campus partnerships",
        current_copy: "Old intro.",
        proposed_copy: "New intro with [Director to confirm] partners.",
        review_flags: ["SSA autonomy wording check"],
      },
    }),
    [verified],
    "00000000-0000-0000-0000-000000000002",
  );
  const text = JSON.stringify(built.blocks);
  assertStringIncludes(text, "https://www.unitedsikhmovement.org/about");
  assertStringIncludes(text, "Staged only");
  assertStringIncludes(text, "/portal/review");
  assertStringIncludes(text, "approve_staged_update");
  assertStringIncludes(built.content, "Proposed copy:\nNew intro");
  assert(built.needsConfirm);
});

Deno.test("updateCardBlocks removes the clicked button and adds a status line above the footer", () => {
  const built = buildCard(card({}), [verified], "00000000-0000-0000-0000-000000000003");
  const updated = updateCardBlocks(built.blocks, "save_to_brain", "🧠 Saved to Second Brain by <@U1>");
  const actions = updated.find((b) => b.type === "actions")!;
  assertEquals(actions.elements.map((e: { action_id: string }) => e.action_id), ["shorten_250", "flag_outdated"]);
  const statusIdx = updated.findIndex((b) => b.block_id === "sb_status");
  const footerIdx = updated.findIndex((b) => b.block_id === "sb_footer");
  assert(statusIdx >= 0 && statusIdx === footerIdx - 1);
  const again = updateCardBlocks(updated, "flag_outdated", "🚩 Flagged by <@U2>");
  assertEquals(again.find((b) => b.block_id === "sb_status")!.elements.length, 2);
});

Deno.test("help card covers all four workflows within Slack limits", () => {
  const blocks = helpCard();
  const text = JSON.stringify(blocks);
  for (const w of ["Grants", "Google Ad Grants", "Website Changes", "Event Planning"]) assertStringIncludes(text, w);
  for (const b of blocks) if (b.type === "section") assert(b.text.text.length <= 3000);
});
