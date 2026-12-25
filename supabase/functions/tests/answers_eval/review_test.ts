import { assert, assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1";
import { scanQuery, syncBatch } from "../../second-brain-notion-sync/checkpoint.ts";
import { safeProperties } from "../../second-brain-notion-sync/records.ts";
import { asksAbout13HacksAttendance, listNotice } from "../../second-brain-slack/evidence.ts";
import { buildUserTurn, generateCard } from "../../second-brain-slack/llm.ts";
import { checkFigures, citedIndexes, readSourceMap } from "../../second-brain-slack/memory.ts";
import { redactPII } from "../../second-brain-slack/pii.ts";
import { routeWorkflow } from "../../second-brain-slack/text.ts";
import { executeTool, ToolContext } from "../../second-brain-slack/tools.ts";
import { splitPortalQuestion } from "../../usm-agent/portal.ts";
import { generateDrafts } from "../../usm-marketing/draft-model.ts";

for (
  const text of [
    "45 students are on the way",
    "3 teams won first place",
    "120 people joined our blood drive",
    "2026-03-14 2026-03-15",
    "2023 2024 2025 2026",
    "Guru Nanak birthday celebration drew 300 students",
    "https://docs.google.com/spreadsheets/d/test/edit#gid=1234567890",
  ]
) {
  Deno.test("redaction preserves " + text, () => assertEquals(redactPII(text).text, text));
}

Deno.test("sensitive dates, payment numbers and phone numbers are still redacted", () => {
  for (
    const text of [
      "Birthday: May 4, 1995",
      "DOB 1995-05-04",
      "birthday is 5/4/1995",
      "Card: 4000 0000 0000 0000",
      "123 Elm Street",
      "1234567890",
    ]
  ) {
    assert(!/\d/.test(redactPII(text).text), text);
  }
  const url = "https://docs.google.com/spreadsheets/d/test/edit#gid=1234567890";
  assertEquals(redactPII(url + " or call 2125550123").text, url + " or call [REDACTED-PHONE]");
  const ctx = new ToolContext(1);
  ctx.addSource({ kind: "sheet", title: "Test", snippet: "", url });
  assertEquals(ctx.sources[0].url, url);
});

Deno.test("figure checks preserve headings, shared citations and formatted timestamps", () => {
  const refs = readSourceMap([
    { index: 3, kind: "record", title: "Retreat", snippet: "2026-09-05T17:00:00Z had 85 attendees" },
    { index: 4, kind: "record", title: "Conference", snippet: "40 participants" },
  ]);
  assertEquals(citedIndexes("85 and 40 people [3, 4]"), [3, 4]);
  for (const text of ["*Spring 2026 events*", "In 2026", "85 and 40 people [3, 4]", "Sep 05 at 5 PM [3]"]) {
    assertEquals(checkFigures(text, refs), text);
  }
  const unverified = "Here are the 2 upcoming events:\n85 participants [3]\n55 participants [4]";
  const checked = checkFigures(unverified, refs);
  assert(checked.startsWith(unverified));
  assertEquals(checked.match(/Director to confirm/g)?.length, 1);
});

Deno.test("only attendance questions trigger the 13Hacks cross-check", () => {
  assert(!asksAbout13HacksAttendance("How many sponsors did 13Hacks have?"));
  assert(asksAbout13HacksAttendance("How many people attended 13Hacks?"));
});

Deno.test("portal page text reaches the answer without influencing search, routing or model choice", () => {
  const prompt = "How do we review a post?\n\n(Asked from the portal page /portal/dashboard.)\nAd Grants CTR and photo summary";
  const args = splitPortalQuestion(prompt);
  assertEquals(args.question, "How do we review a post?");
  assertEquals(routeWorkflow(args.question), null);
  const turn = buildUserTurn({
    ...args,
    userId: null,
    history: [],
    contextText: "",
    websiteCopy: "",
    historical: false,
    workflowHint: "answer",
    tools: { drive: true, web: false, grantCheck: false, ctx: new ToolContext(1) },
  });
  assertStringIncludes(turn, "use search_docs first");
  assertStringIncludes(turn, prompt);
});

const pages = ["one", "broken", "three"].map((id) => ({ id, last_edited_time: "2026-12-01" }));
for (const failAt of ["build", "ingest"]) {
  Deno.test("sync advances past a persistent " + failAt + " failure after three attempts", async () => {
    let state = {};
    for (let attempt = 1; attempt <= 3; attempt++) {
      const saved: string[] = [];
      const result = await syncBatch(pages, state, async (page) => {
        if (page.id === "broken" && failAt === "build") throw new Error("bad page");
        return page.id;
      }, async (items) => {
        saved.push(...items);
        return items.map((id) => ({ ok: id !== "broken" }));
      });
      assert(saved.includes("three"));
      assertEquals(result.advance, attempt === 3);
      assertEquals(result.failures.map((f) => [f.id, f.attempt, f.skipped]), [["broken", attempt, attempt === 3]]);
      state = JSON.parse(JSON.stringify(state));
    }
    assertEquals(state, {});
  });
}

Deno.test("a transport outage never skips a whole batch and a recovered page clears its attempts", async () => {
  const state = {};
  const build = async (p: typeof pages[number]) => p.id;
  await assertRejects(() =>
    syncBatch(pages, state, build, async () => {
      throw new Error("offline");
    })
  );
  assertEquals(state, {});
  await syncBatch(pages, state, build, async (ids) => ids.map((id) => ({ ok: id !== "broken" })));
  assert((await syncBatch(pages, state, build, async (ids) => ids.map(() => ({ ok: true })))).advance);
  assertEquals(state, {});
  assertEquals(scanQuery().sorts[0].timestamp, "created_time");
  assertEquals(scanQuery("2026-12-01").sorts[0].timestamp, "last_edited_time");
  assertEquals(safeProperties({ Related: { type: "relation", relation: [{ id: "raw-id" }] } }, () => "raw-id"), {
    Related: null,
  });
});

Deno.test("record tools disclose truncation and incomplete backfills, including empty results", async () => {
  const saved = globalThis.fetch;
  const env = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const prior = env.map((k) => Deno.env.get(k));
  let status = "";
  try {
    Deno.env.set(env[0], "https://fixture.invalid");
    Deno.env.set(env[1], "fixture");
    globalThis.fetch = (async (request) => {
      const url = new URL(request instanceof Request ? request.url : String(request));
      if (url.pathname.endsWith("/automation_state")) return Response.json({ value: {} });
      status = url.searchParams.get("status") ?? "";
      const rows = Array.from({ length: 12 }, (_, i) => ({ title: "Test " + i, currency: "Current" }));
      return Response.json(rows, { headers: { "content-range": "0-11/21" } });
    }) as typeof fetch;
    const ctx = new ToolContext(1);
    const input = { dataset: "tasks", operation: "list", filters: [{ field: "status", op: "eq", value: "open" }] };
    const result = await executeTool("query_records", input, ctx);
    assertEquals(status, "ilike.open");
    assertStringIncludes(result.content, "showing 12 of 21");
    assertStringIncludes(result.content, "Backfill not ready");
    assertEquals(ctx.sources.length, 12);
    assert((await executeTool("query_records", { ...input, operation: "count" }, ctx)).isError);
    assertStringIncludes(listNotice(0, 0, false, false), "Backfill not ready");
    assertStringIncludes(listNotice(1, 1, true, true), "skipped");
    assertEquals(listNotice(12, 12, true, false), "");
  } finally {
    globalThis.fetch = saved;
    env.forEach((k, i) => prior[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, prior[i]!));
  }
});

Deno.test("marketing discards partial and declined drafts before using the next model", async () => {
  const models: string[] = [];
  const send = (async (_url, init) => {
    const call = JSON.parse(String(init?.body));
    models.push(call.model);
    assertEquals(call.max_tokens, 16000);
    assertEquals(call.output_config.format.type, "json_schema");
    assertEquals(call.tool_choice, undefined);
    const stop_reason = ["max_tokens", "refusal", "end_turn"][models.length - 1];
    const text = JSON.stringify({ posts: [stop_reason], needs_human: [] });
    return Response.json({ stop_reason, content: [{ type: "text", text }] });
  }) as typeof fetch;
  const drafts = await generateDrafts("claude-opus-5-5", "test", "system", "draft", {}, send);
  assertEquals(models, ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
  assertEquals(drafts.input.posts, ["end_turn"]);
  assertEquals(drafts.model, "claude-haiku-5-5");
});

Deno.test("Opus availability failures use Haiku with the original output schema", async () => {
  const saved = globalThis.fetch;
  const prior = Deno.env.get("ANTHROPIC_API_KEY");
  const models: string[] = [];
  try {
    Deno.env.set("ANTHROPIC_API_KEY", "fixture");
    globalThis.fetch = (async (request, init) => {
      const params = JSON.parse(String(init?.body ?? await (request as Request).text()));
      models.push(params.model);
      if (params.model === "claude-opus-5-5") {
        return Response.json({ error: { message: "offline" } }, { status: 503, headers: { "x-should-retry": "false" } });
      }
      assertEquals(params.output_config.format.type, "json_schema");
      assertEquals(params.fallbacks, undefined);
      return Response.json({
        stop_reason: "end_turn",
        content: [{ type: "text", text: JSON.stringify({ workflow: "answer", body: "OK" }) }],
        usage: {},
      });
    }) as typeof fetch;
    const result = await generateCard({
      question: "Hello",
      history: [],
      userId: null,
      contextText: "",
      websiteCopy: "",
      workflowHint: "answer",
      historical: false,
    });
    assertEquals(result.card.body, "OK");
    assertEquals(models, ["claude-opus-5-5", "claude-haiku-5-5"]);
  } finally {
    globalThis.fetch = saved;
    if (prior === undefined) Deno.env.delete("ANTHROPIC_API_KEY");
    else Deno.env.set("ANTHROPIC_API_KEY", prior);
  }
});
