// Unit tests for the v3 Slack bot pieces: Google auth + tool formatting, thread citation memory,
// grant duplicate filtering, and Slack heading/newline formatting. No network, no Supabase.
// Run from the repo root:
//   DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/
import { assert, assertEquals, assertFalse, assertStringIncludes } from "jsr:@std/assert@1";
import { buildCard, trustStatus } from "../second-brain-slack/cards.ts";
import {
  base64url,
  buildDriveQuery,
  buildServiceAccountJwt,
  columnLetter,
  formatDriveFiles,
  formatSheetValues,
  getAccessToken,
  parseA1Start,
  parseServiceAccount,
  resetTokenCache,
} from "../second-brain-slack/google.ts";
import { filterDuplicateGrants, matchExistingGrant, normalizeFunder, wantsGrantDiscovery, type ExistingGrant } from "../second-brain-slack/grant-discovery.ts";
import { buildUserTurn } from "../second-brain-slack/llm.ts";
import {
  citedIndexes,
  formatThreadMemory,
  isCitationFollowUp,
  maxIndex,
  offsetRows,
  type PriorReply,
  readSourceMap,
  resolveCitations,
  sourceMapFromRows,
  sourcesFromMap,
} from "../second-brain-slack/memory.ts";
import { capabilitiesNote, type CardOutput } from "../second-brain-slack/prompt.ts";
import type { RankedRow } from "../second-brain-slack/retrieval.ts";
import { fixGluedHeadings, splitForBlocks, toSlackMrkdwn } from "../second-brain-slack/text.ts";
import { executeTool, ToolContext } from "../second-brain-slack/tools.ts";

// ───────────────────────────── Google auth ─────────────────────────────

async function testServiceAccount() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const b64 = btoa(String.fromCharCode(...der)).match(/.{1,64}/g)!.join("\n");
  const pem = "-----BEGIN PRIVATE KEY-----\n" + b64 + "\n-----END PRIVATE KEY-----\n";
  // Escaped newlines, the way the secret often arrives from a dashboard paste.
  const json = JSON.stringify({ type: "service_account", client_email: "usm-brain@usm.iam.gserviceaccount.com", private_key: pem }).replace(/\\n/g, "\\\\n");
  return { pair, json };
}

function decode(part: string) {
  return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (part.length % 4)) % 4)));
}

Deno.test("service account JWT is RS256-signed with the read-only Drive + Sheets scopes", async () => {
  const { pair, json } = await testServiceAccount();
  const sa = parseServiceAccount(json)!;
  assert(sa.private_key.includes("\n-----END PRIVATE KEY-----"));
  assertEquals(sa.token_uri, "https://oauth2.googleapis.com/token");
  const jwt = await buildServiceAccountJwt(sa, ["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/spreadsheets.readonly"], 1_700_000_000);
  const [h, c, sig] = jwt.split(".");
  assertEquals(decode(h), { alg: "RS256", typ: "JWT" });
  const claims = decode(c);
  assertEquals(claims.iss, "usm-brain@usm.iam.gserviceaccount.com");
  assertEquals(claims.aud, "https://oauth2.googleapis.com/token");
  assertEquals(claims.scope, "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/spreadsheets.readonly");
  assertEquals(claims.exp - claims.iat, 3600);
  const raw = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (sig.length % 4)) % 4)), (ch) => ch.charCodeAt(0));
  assert(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, raw, new TextEncoder().encode(h + "." + c)));
  assertEquals(base64url("??>"), "Pz8-");
});

Deno.test("parseServiceAccount degrades to null on a missing or malformed secret", () => {
  assertEquals(parseServiceAccount(undefined), null);
  assertEquals(parseServiceAccount(""), null);
  assertEquals(parseServiceAccount("{not json"), null);
  assertEquals(parseServiceAccount(JSON.stringify({ client_email: "x" })), null);
});

Deno.test("access token is exchanged once and cached until near expiry", async () => {
  const { json } = await testServiceAccount();
  Deno.env.set("GOOGLE_SERVICE_ACCOUNT_JSON", json);
  resetTokenCache();
  let calls = 0;
  let body = "";
  const fake = ((_url: string, init?: RequestInit) => {
    calls++;
    body = String(init?.body);
    return Promise.resolve(new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 }));
  }) as unknown as typeof fetch;
  try {
    assertEquals(await getAccessToken(fake), "ya29.test");
    assertEquals(await getAccessToken(fake), "ya29.test");
    assertEquals(calls, 1);
    assertStringIncludes(body, "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer");
  } finally {
    Deno.env.delete("GOOGLE_SERVICE_ACCOUNT_JSON");
    resetTokenCache();
  }
});

// ───────────────────────────── Drive / Sheets formatting ─────────────────────────────

Deno.test("sheet rows: private contact columns dropped, PII redacted, rows cite real row/column", () => {
  const values = [
    ["Event", "Date", "Student Email", "Phone #", "Attendees", "Notes"],
    ["Spring Midwest Leadership Retreat", "2026-04-11", "a.singh@gmail.com", "(312) 555-0199", "64", "Call coordinator at 312-555-0100"],
    ["Salok M9 Katha", "2026-02-02", "b.kaur@yahoo.com", "773 555 0142", "38", "Contact b.kaur@yahoo.com"],
  ];
  const f = formatSheetValues(values);
  assertEquals(f.droppedColumns, ["C (Student Email)", "D (Phone #)"]);
  assertFalse(f.text.includes("gmail.com"));
  assertFalse(f.text.includes("yahoo.com"));
  assertFalse(f.text.includes("555-0100"));
  assertStringIncludes(f.text, "row | A | B | E | F");
  assertStringIncludes(f.text, "2 | Spring Midwest Leadership Retreat | 2026-04-11 | 64 | Call coordinator at [REDACTED-PHONE]");
  assertStringIncludes(f.text, "3 | Salok M9 Katha | 2026-02-02 | 38 | Contact [REDACTED-EMAIL]");
  assertEquals(f.rows, 3);
  assertEquals(f.redactions, 2);
});

Deno.test("sheet ranges keep their offsets and output stays capped", () => {
  assertEquals(parseA1Start("'Spring ''26'!C5:F40"), { tab: "Spring '26", row: 5, col: 2 });
  assertEquals(parseA1Start("Sheet1!A1:B2"), { tab: "Sheet1", row: 1, col: 0 });
  assertEquals(columnLetter(0), "A");
  assertEquals(columnLetter(27), "AB");
  const f = formatSheetValues([["x", "12"], ["y", "7"]], { startRow: 14, startCol: 4 });
  assertStringIncludes(f.text, "row | E | F\n14 | x | 12\n15 | y | 7");
  const big = Array.from({ length: 2000 }, (_, i) => ["row " + i, "value ".repeat(10)]);
  const capped = formatSheetValues(big, { maxChars: 5000 });
  assert(capped.text.length <= 5000);
  assert(capped.truncated);
});

Deno.test("drive query escapes quotes and narrows by type; listings redact names", () => {
  const q = buildDriveQuery("O'Brien 13Hacks photos", "image");
  assertEquals(q, "trashed = false and fullText contains 'o\\'brien' and fullText contains '13hacks' and mimeType contains 'image/'");
  assertEquals(buildDriveQuery("midwest retreat", "folder", "any_name"), "trashed = false and (name contains 'midwest' or name contains 'retreat') and mimeType = 'application/vnd.google-apps.folder'");
  const out = formatDriveFiles([{ id: "abc", name: "Contact list jane@gmail.com", mimeType: "image/jpeg", webViewLink: "https://drive.google.com/file/d/abc/view", parentName: "13Hacks 2025" }]);
  assertStringIncludes(out, "[REDACTED-EMAIL] [image] | id: abc | in folder: 13Hacks 2025 | link: https://drive.google.com/file/d/abc/view");
});

Deno.test("drive tools fail soft without GOOGLE_SERVICE_ACCOUNT_JSON", async () => {
  Deno.env.delete("GOOGLE_SERVICE_ACCOUNT_JSON");
  const ctx = new ToolContext(11);
  const r = await executeTool("read_sheet", { spreadsheet_id: "1YkbGvXgZgXTT9OwzU9jsypGNlW6WtOfayVjy0e2LNLA" }, ctx);
  assert(r.isError);
  assertStringIncludes(r.content, "not connected");
  assertEquals(ctx.sources.length, 0);
  assertEquals(ctx.nextIndex, 11);
});

// ───────────────────────────── Thread citation memory ─────────────────────────────

function row(rank: number, title: string, content: string, over: Partial<RankedRow> = {}): RankedRow {
  return {
    rank,
    chunk_id: "c" + rank + title,
    source_id: "src-" + title.toLowerCase().replace(/\W+/g, "-"),
    title,
    content,
    heading: null,
    source_url: "https://notion.so/" + rank,
    notion_url: null,
    trust_level: "verified",
    currency: "Current",
    year: 2026,
    similarity: 0.8,
    ...over,
  } as RankedRow;
}

const firstReplyRows = [
  row(1, "USM Nonprofit Master Narrative", "USM supports campus SSAs as independent partners."),
  row(2, "Grant Writing Best Practices", "Lead with need, then outcomes."),
  row(7, "SSA Network YoY 2025", "Across the network, 472 students attended SSA-hosted events in 2025."),
];

const priorReply: PriorReply = {
  message_ts: "1700000100.000200",
  title: "SSA reach summary",
  content: "Our SSA network reached 472 students [7].",
  sources: sourceMapFromRows(firstReplyRows),
};

Deno.test("follow-up 'where did you get the 472 figure?' resolves to the original [7]", () => {
  const hits = resolveCitations("where did you get the 472 figure?", [priorReply]);
  assertEquals(hits.length, 1);
  assertEquals(hits[0].entry.index, 7);
  assertEquals(hits[0].entry.title, "SSA Network YoY 2025");
  assert(isCitationFollowUp("where did you get the 472 figure?"));
});

Deno.test("follow-up 'check [7]' keeps [7] pointing at the same excerpt even after a new search", () => {
  assertEquals(citedIndexes("can you check [7] and source 2?").sort(), [2, 7]);
  // A brand-new search ranks a different document 7th: it must be renumbered after the stored map.
  const fresh = [row(1, "Event Promotion SOP", "Review gates."), row(7, "Website copy", "Some other text.")];
  const shifted = offsetRows(fresh, maxIndex(priorReply.sources));
  assertEquals(shifted.map((r) => r.rank), [8, 14]);
  const memory = formatThreadMemory([priorReply], "check [7]");
  assertStringIncludes(memory, "[7] SSA Network YoY 2025");
  assertStringIncludes(memory, "472 students attended");
  assertStringIncludes(memory, "you asked about [7] → [7] SSA Network YoY 2025");
  // Footer for this follow-up cites the original source, not "Website copy".
  const entries = [...sourceMapFromRows(shifted), ...priorReply.sources];
  const refs = sourcesFromMap(entries, [7]);
  assertEquals(refs.map((r) => r.title), ["SSA Network YoY 2025"]);
});

Deno.test("thread memory flags a figure that is in none of the stored excerpts", () => {
  const memory = formatThreadMemory([priorReply], "where did 913 come from?");
  assertStringIncludes(memory, "\"913\" does not appear in any stored excerpt");
  assertEquals(formatThreadMemory([], "where did 913 come from?"), "");
});

Deno.test("stored source maps round-trip and junk is ignored", () => {
  const stored = JSON.parse(JSON.stringify(priorReply.sources));
  assertEquals(readSourceMap(stored), priorReply.sources);
  assertEquals(readSourceMap([{ index: "x" }, null, { index: 3, title: "T", snippet: "s", kind: "sheet" }]).map((e) => e.index), [3]);
  assertEquals(readSourceMap(undefined), []);
});

Deno.test("user turn puts thread memory first and states live capabilities", () => {
  const turn = buildUserTurn({
    history: [],
    question: "where did you get 472?",
    userId: "U1",
    contextText: "[8] ...",
    websiteCopy: "",
    workflowHint: "answer",
    historical: false,
    threadMemory: formatThreadMemory([priorReply], "where did you get 472?"),
  });
  assert(turn.indexOf("THREAD SOURCE MEMORY") < turn.indexOf("SECOND BRAIN EXCERPTS"));
  assertStringIncludes(turn, "Google Drive / Sheets are NOT connected");
  assertStringIncludes(capabilitiesNote({ drive: true, web: true, grantCheck: true }), "Live web search is available");
  assertFalse(capabilitiesNote({ drive: true, web: true, grantCheck: true }).includes("Grok"));
});

// ───────────────────────────── Grants ─────────────────────────────

const existing: ExistingGrant[] = [
  { funder: "The Sikh Coalition Foundation, Inc.", title: "Youth Leadership Grant 2026", stage: "submitted", source: "grants_table" },
  { funder: "Sacramento Region Community Foundation", title: "Capacity Building", stage: "draft_zero", source: "grants_table" },
];

Deno.test("grant discovery detection", () => {
  assert(wantsGrantDiscovery("Find me a new grant and make a draft zero for it"));
  assert(wantsGrantDiscovery("any open grants for Sikh youth orgs in California?"));
  assert(wantsGrantDiscovery("research funders for our leadership retreat"));
  assertFalse(wantsGrantDiscovery("give me a draft zero template"));
  assertFalse(wantsGrantDiscovery("what are our current programs?"));
});

Deno.test("grant duplicate filtering skips funders USM already applied to", () => {
  assertEquals(normalizeFunder("The Sikh Coalition Foundation, Inc."), "sikh coalition");
  assert(matchExistingGrant("Sikh Coalition", existing));
  assert(matchExistingGrant("sacramento region community foundation", existing));
  assertEquals(matchExistingGrant("Packard Foundation", existing), null);
  const { fresh, duplicates } = filterDuplicateGrants([
    { name: "Youth Leadership Grant", funder: "Sikh Coalition" },
    { name: "Community Impact Fund", funder: "Packard Foundation" },
    { name: "Capacity Building", funder: "Sacramento Region Community Foundation" },
  ], existing);
  assertEquals(fresh.map((g) => g.funder), ["Packard Foundation"]);
  assertEquals(duplicates.length, 2);
});

Deno.test("check_existing_grants tool marks pipeline matches", async () => {
  const ctx = new ToolContext(1, existing);
  const r = await executeTool("check_existing_grants", { names: ["Sikh Coalition Foundation", "Packard Foundation"] }, ctx);
  assertFalse(r.isError);
  assertStringIncludes(r.content, "ALREADY_IN_PIPELINE: Sikh Coalition Foundation");
  assertStringIncludes(r.content, "NEW: Packard Foundation");
});

// ───────────────────────────── Slack formatting ─────────────────────────────

Deno.test("glued headings from live Slack outputs get their own paragraph", () => {
  const cases: [string, string][] = [
    ["Use the Master Narrative boilerplate [9].Step 2: Draft Zero", "Use the Master Narrative boilerplate [9].\n\nStep 2: Draft Zero"],
    ["Confirm the deadline on the funder site [5].Next step:", "Confirm the deadline on the funder site [5].\n\nNext step:"],
    ["I could not find photos in that folder.Closest thing available:", "I could not find photos in that folder.\n\nClosest thing available:"],
    ["The 2024 retreat was not held [1].What happened", "The 2024 retreat was not held [1].\n\nWhat happened"],
    ["Drafted the overview [2].*Statement of Need*\nStudents...", "Drafted the overview [2].\n\n*Statement of Need*\nStudents..."],
  ];
  for (const [input, want] of cases) assertEquals(toSlackMrkdwn(input), want);
});

Deno.test("formatting repair leaves links, decimals, abbreviations and inline labels alone", () => {
  const keep = [
    "See <https://www.unitedsikhmovement.org/About|About.Us> and https://example.org/Path.Name for details.",
    "Budget grew 1.5x in the U.S. this year.",
    "*Subject line:* Join us at the Retreat",
    "`config.Value` stays as code.",
  ];
  for (const s of keep) assertEquals(fixGluedHeadings(s), s);
  // Prose with a missing space just gets the space back.
  assertEquals(fixGluedHeadings("We confirmed the venue with the SSA board and the campus office yesterday.Then we sent the flyer out to every chapter."), "We confirmed the venue with the SSA board and the campus office yesterday. Then we sent the flyer out to every chapter.");
});

Deno.test("bullets, numbered steps and bold heading lines are separated cleanly", () => {
  assertEquals(toSlackMrkdwn("Two options [3]. • Option A\n• Option B"), "Two options [3].\n• Option A\n• Option B");
  assertEquals(toSlackMrkdwn("Done [4]. 2) Website Listing"), "Done [4].\n2) Website Listing");
  assertEquals(toSlackMrkdwn("Intro paragraph.\n*Step 2: Draft Zero*\nBody"), "Intro paragraph.\n\n*Step 2: Draft Zero*\nBody");
  // ## headings no longer eat the blank line before them.
  assertEquals(toSlackMrkdwn("Intro.\n\n## Next steps\n\n- one"), "Intro.\n\n*Next steps*\n\n• one");
  const pieces = splitForBlocks(toSlackMrkdwn(("Para [1].Step 2: Draft Zero\n\n" + "word ".repeat(400) + "\n\n").repeat(6)));
  for (const p of pieces) assert(p.length <= 2900);
});

// ───────────────────────────── Cards ─────────────────────────────

Deno.test("live Google Sheet sources count as verified; web sources ask for a check", () => {
  const sheet = { n: 11, source_id: "", title: "Google Sheet: USM Events / Spring 2026", url: "https://docs.google.com/spreadsheets/d/x/edit#gid=0", trust_level: "google_live", currency: "Current" };
  const web = { n: 12, source_id: "", title: "Example Foundation Youth Grant", url: "https://example.org/grant", trust_level: "web", currency: "Current" };
  assertEquals(trustStatus([sheet], false).label, "✅ Verified (Current)");
  assertStringIncludes(trustStatus([sheet, web], false).label, "live web results");
  const c: CardOutput = {
    workflow: "answer",
    title: "Spring retreat attendance",
    body: "64 students [11].",
    sources_used: [11],
    needs_director_confirmation: false,
    drive_image_file_id: "",
    website_change: { target_page: "", target_section: "", change_summary: "", current_copy: "", proposed_copy: "", review_flags: [] },
    ad_set: { campaign_theme: "", landing_page: "", headlines: [], descriptions: [], keywords: [], negative_keywords: [] },
  };
  const built = buildCard(c, [sheet], "00000000-0000-0000-0000-000000000009");
  assertStringIncludes(JSON.stringify(built.blocks), "(live Drive)");
});
