// Unit tests for the pure grants modules (_shared/grants.ts, _shared/grant-cards.ts).
// No network, no Supabase, no Notion. Run from the repo root:
//   DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/
import { assert, assertEquals, assertFalse, assertStringIncludes } from "jsr:@std/assert@1";
import {
  dashless,
  deadlineCountdownEligible,
  extractDeadlinePhrase,
  type ExistingGrant,
  GRANT_STAGES,
  grantCountdownRunKey,
  grantCountdownsDue,
  grantDigestRunKey,
  grantMilestoneFor,
  type GrantRow,
  mapNotionGrant,
  mapNotionStage,
  mergeForUpdate,
  type NotionGrantInput,
  NOTION_STAGE_TO_STAGE,
  packValue,
  parseUnambiguousDeadline,
  requiredPermission,
  resolveDeadline,
  STAGE_TO_NOTION_STAGE,
  STAGE_TO_NOTION_STATUS,
  unpackValue,
} from "../_shared/grants.ts";
import {
  buildDirectorHome,
  buildGrantCard,
  buildGrantCountdown,
  buildGrantDigest,
  buildMemberHome,
  capBlocks,
  grantFactsForPrompt,
  type HomeData,
  SLACK_HOME_MAX_BLOCKS,
  SLACK_MAX_BLOCKS,
  SLACK_SECTION_MAX,
} from "../_shared/grant-cards.ts";
import type { Block } from "../second-brain-rhythms/lib.ts";

const GRANTS = "C0GRANTS";
const ID = "11111111-2222-3333-4444-555555555555";
// Noon ET on Sun Dec 20, 2026.
const NOW = new Date("2026-12-20T17:00:00Z");

function grant(p: Partial<GrantRow> = {}): GrantRow {
  return { id: ID, title: "Community Fund", funder: "Example Foundation", amount: null, deadline: null, stage: "selected", ...p };
}

function notion(p: Partial<NotionGrantInput> = {}): NotionGrantInput {
  return {
    page_id: "438ba3cd-3947-8000-aaaa-000000000001",
    url: "https://www.notion.so/x",
    title: "Community Fund",
    funder_titles: ["Example Foundation"],
    funder_url: null,
    amount: null,
    amount_note: null,
    deadline_start: null,
    stage_label: "2. Selected",
    status: null,
    currency: "Current",
    year: "2027",
    kind: null,
    program: null,
    notes: null,
    requirements: null,
    source_doc: null,
    ...p,
  };
}

function allText(blocks: Block[]): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(blocks);
  return out;
}

function assertSlackSafe(blocks: Block[], max = SLACK_MAX_BLOCKS) {
  assert(blocks.length <= max, `${blocks.length} blocks > ${max}`);
  for (const b of blocks) {
    // deno-lint-ignore no-explicit-any
    const t = (b as any).text?.text;
    if (typeof t === "string") assert(t.length <= SLACK_SECTION_MAX, `section ${t.length} chars`);
  }
  for (const s of allText(blocks)) {
    assertFalse(/[\w.+-]+@[\w-]+\.[\w.]+/.test(s), `email-like text: ${s}`);
    assertFalse(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/.test(s), `phone-like text: ${s}`);
  }
}

// ── Stage mapping ───────────────────────────────────────────────────────────

Deno.test("every Notion stage label maps to one of the 9 stages and back", () => {
  assertEquals(Object.keys(NOTION_STAGE_TO_STAGE).length, 9);
  for (const s of GRANT_STAGES) {
    const label = STAGE_TO_NOTION_STAGE[s];
    assert(label, `no Notion label for ${s}`);
    assertEquals(mapNotionStage(label), { stage: s, needsConfirm: false });
    assert(STAGE_TO_NOTION_STATUS[s]);
  }
});

Deno.test("blank or unknown Notion stage -> research, flagged for a director", () => {
  assertEquals(mapNotionStage(null), { stage: "research", needsConfirm: true });
  assertEquals(mapNotionStage("  "), { stage: "research", needsConfirm: true });
  assertEquals(mapNotionStage("Maybe later"), { stage: "research", needsConfirm: true });
  const m = mapNotionGrant(notion({ stage_label: null }));
  assertEquals(m.stage, "research");
  assertStringIncludes(m.notes ?? "", "[Director to confirm] stage");
});

// ── Deadlines ───────────────────────────────────────────────────────────────

Deno.test("deadline phrase keeps only deadline clauses, verbatim, and drops (Name) asides", () => {
  const notes = "Great fit for youth programs (Sam). Rolling LOI; full proposal by invite. Talked to the program officer.";
  assertEquals(extractDeadlinePhrase(notes), "Rolling LOI");
  assertEquals(extractDeadlinePhrase("Deadline Aug 27 (Sam), board meets in fall."), "Deadline Aug 27");
  assertEquals(extractDeadlinePhrase("Strong relationship. Ask about capacity funding."), null);
  assertEquals(extractDeadlinePhrase(null), null);
  // A comma inside a date does not split the clause.
  assertEquals(extractDeadlinePhrase("Deadline Jan 5, 2027. Needs budget."), "Deadline Jan 5, 2027");
});

Deno.test("deadline phrase never keeps names, credentials or contact cues (patterns seen in real Notes)", () => {
  assertEquals(extractDeadlinePhrase("Submitted, rolling deadline. Outcome not recorded. LOI signed by Pat Example."), "rolling deadline");
  assertEquals(extractDeadlinePhrase("Due Oct 8th. The draft doc contains a portal login and password; not copied here."), "Due Oct 8th");
  assertEquals(extractDeadlinePhrase("Follow up through Sam. Task due Dec 21, 2026."), "Task due Dec 21, 2026");
  assertEquals(extractDeadlinePhrase("Deadline soon, contact jo@example.org"), "Deadline soon");
  // A month abbreviation's dot does not end the sentence.
  assertEquals(extractDeadlinePhrase("Header says 'Due: Nov. 14, 2025' (year as written)."), "Header says 'Due: Nov. 14, 2025' (year as written)");
});

Deno.test("only unambiguous wording with a year becomes a date; a year is never inferred", () => {
  assertEquals(parseUnambiguousDeadline("Deadline Jan 5, 2027"), "2027-01-05");
  assertEquals(parseUnambiguousDeadline("Due: March 3rd, 2027"), "2027-03-03");
  assertEquals(parseUnambiguousDeadline("Deadline Aug 27"), null); // no year
  assertEquals(parseUnambiguousDeadline("Rolling LOI"), null);
  assertEquals(parseUnambiguousDeadline("Deadline early Feb 1, 2027"), null); // hedge
  assertEquals(parseUnambiguousDeadline("Deadline around Feb 1, 2027"), null);
  assertEquals(parseUnambiguousDeadline("Deadline Feb 1, 2027 or Mar 1, 2027"), null); // two dates
  assertEquals(parseUnambiguousDeadline("Deadline was Feb 1, 2026 last year"), null);
  assertEquals(parseUnambiguousDeadline("Deadline Feb 30, 2027"), null); // not a real date
  assertEquals(parseUnambiguousDeadline("Portal opens Feb 1, 2027"), null); // not a deadline clause
});

Deno.test("resolveDeadline: Notion date wins, otherwise raw text and a review flag", () => {
  assertEquals(resolveDeadline("2027-02-01", "Rolling LOI", "selected"), {
    deadline: "2027-02-01",
    deadline_raw: "2027-02-01",
    deadline_needs_review: false,
  });
  assertEquals(resolveDeadline(null, "Deadline Aug 27.", "research"), {
    deadline: null,
    deadline_raw: "Deadline Aug 27",
    deadline_needs_review: true,
  });
  assertEquals(resolveDeadline(null, "Deadline Jan 5, 2027.", "research").deadline, "2027-01-05");
  // No wording at all: flagged only for active pre-submission grants.
  assertEquals(resolveDeadline(null, null, "draft_zero").deadline_needs_review, true);
  assertEquals(resolveDeadline(null, null, "research").deadline_needs_review, false);
  assertEquals(resolveDeadline(null, null, "awarded").deadline_needs_review, false);
});

// ── Notion row mapping & re-sync ────────────────────────────────────────────

Deno.test("mapNotionGrant: dashless id, Undisclosed funder, placeholder row", () => {
  const m = mapNotionGrant(notion({ funder_titles: [] }));
  assertEquals(m.notion_page_id, "438ba3cd39478000aaaa000000000001");
  assertEquals(m.funder, "Undisclosed");
  assertFalse(m.is_placeholder);
  const p = mapNotionGrant(notion({ title: "Other submitted grants (17 total as of Nov 2, 2026)" }));
  assert(p.is_placeholder);
  assertEquals(dashless("AB-cd"), "abcd");
});

Deno.test("mapNotionGrant never carries an Owner field", () => {
  // deno-lint-ignore no-explicit-any
  const m = mapNotionGrant({ ...notion(), owner: "Someone" } as any) as unknown as Record<string, unknown>;
  assertFalse("owner" in m);
  assertFalse("owner_id" in m);
});

Deno.test("re-sync keeps a stage moved locally and never overwrites notes", () => {
  const m = mapNotionGrant(notion({ stage_label: "1. Research", notes: "New note text" }));
  const base: ExistingGrant = {
    id: ID,
    notion_page_id: m.notion_page_id,
    stage: "draft_zero",
    stage_changed_at: "2026-12-10T00:00:00Z",
    notion_last_synced_at: "2026-12-01T00:00:00Z",
    deadline: null,
  };
  const kept = mergeForUpdate(base, m, "2026-12-20T00:00:00Z");
  assert(kept.stageKept);
  assertFalse("stage" in kept.patch);
  assertFalse("notes" in kept.patch);
  assertEquals(kept.patch.notion_last_synced_at, "2026-12-20T00:00:00Z");

  const synced = mergeForUpdate({ ...base, stage_changed_at: "2026-11-01T00:00:00Z" }, m, "2026-12-20T00:00:00Z");
  assertFalse(synced.stageKept);
  assertEquals(synced.patch.stage, "research");
});

Deno.test("re-sync keeps a portal deadline when Notion has none", () => {
  const m = mapNotionGrant(notion({ notes: "Rolling LOI" }));
  const e: ExistingGrant = { id: ID, notion_page_id: m.notion_page_id, stage: "selected", stage_changed_at: null, notion_last_synced_at: null, deadline: "2027-03-01" };
  const { patch } = mergeForUpdate(e, m, "2026-12-20T00:00:00Z");
  assertFalse("deadline" in patch);
  assertEquals(patch.deadline_needs_review, false);
});

// ── Countdown milestones & run keys ─────────────────────────────────────────

Deno.test("grant milestones: 14/7/3/1, missed days fire late once, null outside 1..14", () => {
  assertEquals(grantMilestoneFor(14), 14);
  assertEquals(grantMilestoneFor(13), 14);
  assertEquals(grantMilestoneFor(5), 7);
  assertEquals(grantMilestoneFor(7), 7);
  assertEquals(grantMilestoneFor(3), 3);
  assertEquals(grantMilestoneFor(1), 1);
  assertEquals(grantMilestoneFor(0), null);
  assertEquals(grantMilestoneFor(15), null);
});

Deno.test("grants countdown and digest run keys", () => {
  assertEquals(grantCountdownRunKey(ID, 7, "2026-12-27", "deadline"), `grants_deadline_countdown:${ID}:7d:2026-12-27`);
  assertEquals(grantCountdownRunKey(ID, 3, "2026-12-23", "report"), `grants_deadline_countdown:${ID}:3d:2026-12-23:report`);
  // Sunday Dec 20 -> the Monday before is Dec 14.
  assertEquals(grantDigestRunKey(NOW), "grants_weekly_digest:2026-12-14");
  assertEquals(grantDigestRunKey(new Date("2026-12-21T15:00:00Z")), "grants_weekly_digest:2026-12-21");
});

Deno.test("countdowns count ET calendar days and skip placeholder/Outdated/skipped/closed grants", () => {
  const due = grantCountdownsDue([
    grant({ id: "a", deadline: "2026-12-27" }), // 7 days
    grant({ id: "b", deadline: "2026-12-27", is_placeholder: true }),
    grant({ id: "c", deadline: "2026-12-27", currency: "Outdated" }),
    grant({ id: "d", deadline: "2026-12-27", pipeline_decision: "skipped" }),
    grant({ id: "e", deadline: "2026-12-27", stage: "awarded" }),
    grant({ id: "f", deadline: "2026-12-27", stage: "declined" }),
    grant({ id: "g", deadline: "2027-02-01" }), // too far
    grant({ id: "h", stage: "awarded", report_due: "2026-12-21" }), // report in 1 day
  ], NOW);
  const keys = due.map((d) => d.runKey ?? `${d.grant.id}:${d.milestone}:${d.kind}`);
  assertEquals(due.length, 2, JSON.stringify(keys));
  assert(due.some((d) => d.grant.id === "a" && d.milestone === 7 && d.kind === "deadline"));
  assert(due.some((d) => d.grant.id === "h" && d.milestone === 1 && d.kind === "report"));
  assertFalse(deadlineCountdownEligible(grant({ deadline: "2026-12-27", stage: "submitted" })));
});

// ── Permissions ─────────────────────────────────────────────────────────────

Deno.test("#grants permission split: read/draft for members, state changes for directors", () => {
  for (const a of ["grant_draft_loi", "grant_pull_questions", "grant_open_portal", "shorten_250"]) {
    assertEquals(requiredPermission(a, GRANTS, GRANTS), "member", a);
  }
  for (const a of ["grant_move_stage", "grant_sync_notion", "grant_add_pipeline", "grant_skip", "grant_checklist", "save_to_brain"]) {
    assertEquals(requiredPermission(a, GRANTS, GRANTS), "director", a);
  }
});

Deno.test("outside #grants every button stays director-only (except a plain link)", () => {
  for (const a of ["grant_draft_loi", "shorten_250", "save_to_brain", "approve_staged_update", "flag_outdated", "save_ad_queue"]) {
    assertEquals(requiredPermission(a, "C0OTHER", GRANTS), "director", a);
  }
  // An unset grants channel never opens anything up.
  assertEquals(requiredPermission("shorten_250", "C0OTHER", null), "director");
  assertEquals(requiredPermission("shorten_250", undefined, undefined), "director");
  assertEquals(requiredPermission("grant_open_portal", "C0OTHER", GRANTS), "member");
});

Deno.test("packed button values round-trip and reject junk", () => {
  assertEquals(unpackValue(packValue(ID, "draft_zero")), { grantId: ID, value: "draft_zero" });
  assertEquals(unpackValue(ID), { grantId: ID, value: "" });
  assertEquals(unpackValue("not-a-uuid|x"), null);
  assertEquals(unpackValue(null), null);
});

// ── Block Kit size caps & privacy ───────────────────────────────────────────

Deno.test("grant card shows [Director to confirm] for missing facts and has the trust footer", () => {
  const blocks = buildGrantCard(grant({ funder: null, deadline_raw: "Rolling LOI", deadline_needs_review: true }));
  assertSlackSafe(blocks);
  const text = allText(blocks).join("\n");
  assertStringIncludes(text, "[Director to confirm]");
  assertStringIncludes(text, "Rolling LOI");
  assert(blocks.some((b) => b.block_id === "sb_footer"));
});

Deno.test("grant facts for the LLM never include notes or owner", () => {
  // deno-lint-ignore no-explicit-any
  const g = { ...grant(), notes: "Call the officer about it", owner_id: "x" } as any;
  const facts = grantFactsForPrompt(g);
  assertFalse(facts.includes("Call the officer"));
  assertFalse(/owner/i.test(facts));
});

Deno.test("countdown message is Slack-safe", () => {
  const [c] = grantCountdownsDue([grant({ deadline: "2026-12-27" })], NOW);
  assertSlackSafe(buildGrantCountdown(c).blocks);
});

Deno.test("digest stays <= 50 blocks and <= 2,900 chars per section with a huge pipeline", () => {
  const many: GrantRow[] = [];
  for (let i = 0; i < 300; i++) {
    many.push(grant({
      id: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
      title: `Grant number ${i} with a fairly long descriptive title for testing`,
      stage: GRANT_STAGES[i % GRANT_STAGES.length],
      deadline: i % 3 ? "2026-12-25" : null,
      deadline_needs_review: i % 3 === 0,
      currency: "Current",
    }));
  }
  const { blocks } = buildGrantDigest({ weekOf: "2026-12-14", now: NOW, grants: many });
  assertSlackSafe(blocks);
  assertEquals(blocks[blocks.length - 1].block_id, "sb_footer");
});

Deno.test("digest excludes placeholders and degrades when the query failed", () => {
  const { blocks } = buildGrantDigest({
    weekOf: "2026-12-14",
    now: NOW,
    grants: [grant({ title: "Other submitted grants (17 total as of Nov 2, 2026)", is_placeholder: true, stage: "research" })],
  });
  assertFalse(allText(blocks).join("\n").includes("Other submitted grants"));
  const failed = buildGrantDigest({ weekOf: "2026-12-14", now: NOW, grants: null });
  assertStringIncludes(allText(failed.blocks).join("\n"), "unavailable");
});

Deno.test("capBlocks keeps the footer and adds a 'more' note", () => {
  const blocks: Block[] = Array.from({ length: 80 }, (_, i) => ({ type: "section", block_id: `b${i}`, text: { type: "mrkdwn", text: "x" } }));
  blocks.push({ type: "context", block_id: "sb_footer", elements: [] });
  const capped = capBlocks(blocks);
  assertEquals(capped.length, SLACK_MAX_BLOCKS);
  assertEquals(capped[capped.length - 1].block_id, "sb_footer");
});

Deno.test("App Home: director view fits Slack limits; member view has no counts", () => {
  const d: HomeData = {
    grants: { due14: 2, unclear: 5, byStage: GRANT_STAGES.map((s) => [s, 1] as [string, number]) },
    staged: [["pending_approval", 3], ["edit_requested", null]],
    events: { count: 1, next: [{ title: "Winter retreat", date: "2027-01-10T15:00:00Z" }] },
    intake: [{ label: "SSA applications", current: 4, previous: 2 }, { label: "Form responses", current: null, previous: null }],
    brain: { byCurrency: [["Current", 40], ["Outdated", 3]], openFlags: 1, latestSync: "2026-12-19T12:00:00Z" },
    runs: [{ job: "grants_weekly_digest", status: "sent", at: "2026-12-14T15:00:00Z" }],
  };
  assertSlackSafe(buildDirectorHome(d, NOW), SLACK_HOME_MAX_BLOCKS);
  const member = buildMemberHome();
  assertSlackSafe(member, SLACK_HOME_MAX_BLOCKS);
  const text = allText(member).join("\n");
  assertFalse(/pending approval|SSA applications|due in 14/i.test(text));
});
