import { assert, assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1";
import { fullScanDue, scanQuery, syncBatch, trackSkipped } from "../../second-brain-notion-sync/checkpoint.ts";
import { safeProperties } from "../../second-brain-notion-sync/records.ts";
import { asksAbout13HacksAttendance, listNotice } from "../../second-brain-slack/evidence.ts";
import { buildUserTurn, generateCard } from "../../second-brain-slack/llm.ts";
import { checkFigures, citedIndexes, readSourceMap, requiresDirector } from "../../second-brain-slack/memory.ts";
import { redactPII } from "../../second-brain-slack/pii.ts";
import { routeWorkflow } from "../../second-brain-slack/text.ts";
import { executeTool, ToolContext } from "../../second-brain-slack/tools.ts";
import { splitPortalQuestion } from "../../usm-agent/portal.ts";
import { providerUnavailable, SUMMARY_ATTEMPTS, summaryFailure } from "../../usm-summaries/lib.ts";
import { draftAttempts, generateDrafts } from "../../usm-marketing/draft-model.ts";

for (
  const text of [
    "Spring 2026 Blood Drive",
    "Fall 2025 Food Drive",
    "150 Students Joined Blood Drive",
    "100 Students Food Drive",
    "3 Teams Won First Place",
    "45 Students Are On The Way",
    "October 120 Members Joined Our Drive",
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
      "123 Main Drive",
      "100 Students Food Drive, Boston",
      "123 Blood Drive",
      "42 Main Court, Boston",
      "https://wa.me/14155550100",
      "wa.me/+14155550100",
      "4111111111111111",
      "4111 1111 1111 1111",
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
  assert(asksAbout13HacksAttendance("How many people came to 13Hacks?"));
  assert(!asksAbout13HacksAttendance("How many people came to 13Hacks 2025?"));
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
    ctx.isDirector = true;
    const input = { dataset: "tasks", operation: "list", filters: [{ field: "status", op: "eq", value: "open" }] };
    const result = await executeTool("query_records", input, ctx);
    assertEquals(status, "ilike.open");
    assertStringIncludes(result.content, "showing 12 of 21");
    assertStringIncludes(result.content, "Backfill not ready");
    assertEquals(ctx.sources.length, 12);
    assert((await executeTool("query_records", { ...input, operation: "count" }, ctx)).isError);
    assertStringIncludes(listNotice(0, 0, false, 0), "Backfill not ready");
    assertStringIncludes(listNotice(1, 1, true, 1), "skipped");
    assertEquals(listNotice(12, 12, true, 0), "");
  } finally {
    globalThis.fetch = saved;
    env.forEach((k, i) => prior[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, prior[i]!));
  }
});

Deno.test("marketing reserves most of its budget for the primary and retries once", async () => {
  const primary = "claude-opus-5-5";
  const fallback = "claude-haiku-5-5";
  assertEquals(draftAttempts(primary).map((a) => a.timeout), [85_000, 20_000]);
  assertEquals(draftAttempts(fallback).length, 1);
  for (const failure of ["max_tokens", "refusal"]) {
    const models: string[] = [];
    const send = (async (_url, init) => {
      const call = JSON.parse(String(init?.body));
      models.push(call.model);
      assert(init?.signal instanceof AbortSignal);
      assertEquals(call.max_tokens, models.length === 1 ? 16000 : 4096);
      assertEquals(call.output_config.effort, models.length === 1 ? "high" : "medium");
      assertEquals(call.output_config.format.type, "json_schema");
      assertEquals(call.tool_choice, undefined);
      const stop_reason = models.length === 1 ? failure : "end_turn";
      const text = JSON.stringify({ posts: [stop_reason], needs_human: [] });
      return Response.json({ stop_reason, content: [{ type: "text", text }] });
    }) as typeof fetch;
    const drafts = await generateDrafts(primary, "test", "system", "draft", {}, send);
    assertEquals(models, [primary, fallback]);
    assertEquals(drafts.input.posts, ["end_turn"]);
    assertEquals(drafts.model, fallback);
  }
  let calls = 0;
  const unavailable = (async () => {
    calls++;
    return new Response(null, { status: 503 });
  }) as typeof fetch;
  await assertRejects(() => generateDrafts(primary, "test", "system", "draft", {}, unavailable));
  assertEquals(calls, 2);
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

Deno.test("relative time and small verified list counts are not unsupported figures", () => {
  const refs = readSourceMap([
    { index: 1, title: "A", kind: "record" },
    { index: 2, title: "B", kind: "record" },
  ]);
  const answer = "There are 2 upcoming events in the next 30 days.\n• Retreat [1]\n• Workshop [2]";
  assertEquals(checkFigures(answer, refs), answer);
  assertStringIncludes(checkFigures(answer.replace("2 upcoming", "3 upcoming"), refs), "Director to confirm");
  assertStringIncludes(checkFigures("We had 30 attendees in the past 30 days.", refs), "Director to confirm");
  assertEquals(redactPII("Reference 4111111111111112").text, "Reference 4111111111111112");
});

Deno.test("isolate a crashing page, count only its attempts and advance after three failures", async () => {
  const state = {};
  for (let i = 1; i <= 3; i++) {
    const calls: string[][] = [];
    const result = await syncBatch(pages, state, async (p) => p.id, async (ids) => {
      calls.push(ids);
      if (ids.includes("broken")) throw new Error("worker failed");
      return [{ ok: true }];
    });
    assertEquals(calls, [["one", "broken", "three"], ["one"], ["broken"], ["three"]]);
    assertEquals(result.failures.map((f) => [f.id, f.attempt]), [["broken", i]]);
    assertEquals(result.advance, i === 3);
  }
  assertEquals(state, {});
});

Deno.test("two failures out of two advance after three attempts only with a healthy control", async () => {
  const state = {};
  const badPages = pages.slice(0, 2);
  const run = (healthy: boolean) => syncBatch(
    badPages, state, async (p) => p.id, async (ids) => ids.map(() => ({ ok: false })), async () => healthy,
  );
  await assertRejects(() => run(false));
  assertEquals(state, {});
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await run(true);
    assertEquals(result.failures.map((f) => [f.id, f.attempt, f.skipped]), badPages.map((p) => [p.id, attempt, attempt === 3]));
    assertEquals(result.advance, attempt === 3);
  }
  assertEquals(state, {});
});

Deno.test("embedding and Notion outages leave every attempt untouched", async () => {
  const state = { "attempt:broken": "1" };
  await assertRejects(() => syncBatch(pages, state, async (p) => p.id, async (ids) => ids.map(() => ({ ok: false }))));
  await assertRejects(() =>
    syncBatch(pages, state, async () => {
      throw new Error("offline");
    }, async () => [])
  );
  await assertRejects(() =>
    syncBatch([pages[1]], state, async (p) => p.id, async () => {
      throw new Error("offline");
    }, async () => false)
  );
  assertEquals(state, { "attempt:broken": "1" });
  const singleton = await syncBatch([pages[1]], state, async (p) => p.id, async () => {
    throw new Error("worker limit");
  }, async () => true);
  assertEquals(singleton.failures[0].attempt, 2);
});

Deno.test("weekly scans recover skipped pages and incremental recoveries reduce the caveat", () => {
  const state: Record<string, string> = {};
  const start = "2026-01-01T00:00:00Z";
  assert(fullScanDue(undefined));
  assert(!fullScanDue(start, Date.parse("2026-01-07")));
  assert(fullScanDue(start, Date.parse("2026-01-08")));
  const broken = { id: "broken", skipped: true };
  trackSkipped(state, "events", pages, [broken], start, true);
  trackSkipped(state, "events", pages, [broken], start, true);
  assertEquals(state["incomplete:events"], "1");
  trackSkipped(state, "events", [pages[2]], [], "2026-01-02", false);
  assertEquals(state["incomplete:events"], "1");
  trackSkipped(state, "events", [pages[1]], [], "2026-01-03", false);
  assertEquals(state, {});
});

Deno.test("a skipped page keeps a qualified count available with its citation", async () => {
  const saved = globalThis.fetch;
  const env = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const prior = env.map((k) => Deno.env.get(k));
  try {
    Deno.env.set(env[0], "https://fixture.invalid");
    Deno.env.set(env[1], "fixture");
    globalThis.fetch = (async (request) => {
      const url = new URL(request instanceof Request ? request.url : String(request));
      if (url.pathname.endsWith("/automation_state")) {
        return Response.json({ value: { "ready:events": "2026-01-01", "incomplete:events": "1" } });
      }
      return Response.json([{ title: "Retreat", currency: "Current" }], { headers: { "content-range": "0-0/1" } });
    }) as typeof fetch;
    const ctx = new ToolContext(1);
    ctx.isDirector = true;
    const result = await executeTool("query_records", { dataset: "events", operation: "count" }, ctx);
    assert(!result.isError);
    assertStringIncludes(result.content, "1 page skipped");
    assertEquals(JSON.parse(ctx.sources[0].snippet).value, 1);
    assertEquals(readSourceMap(ctx.sources)[0].coverageNote, ctx.sources[0].coverageNote);
  } finally {
    globalThis.fetch = saved;
    env.forEach((k, i) => prior[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, prior[i]!));
  }
});

Deno.test("non-directors cannot discover, read or reuse director metrics", async () => {
  const saved = globalThis.fetch;
  const env = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const prior = env.map((k) => Deno.env.get(k));
  let snapshotReads = 0;
  try {
    Deno.env.set(env[0], "https://fixture.invalid");
    Deno.env.set(env[1], "fixture");
    globalThis.fetch = (async (request) => {
      const url = new URL(request instanceof Request ? request.url : String(request));
      if (url.pathname.endsWith("/metric_definitions")) {
        const defs = [{ key: "ad_grants", label: "Ad Grants", audience: "director" }, {
          key: "students_reached",
          label: "Students reached",
          audience: "public",
        }];
        const audience = url.searchParams.get("audience");
        const key = url.searchParams.get("key");
        return Response.json(defs.filter((d) => (!audience || audience.includes(d.audience)) && (!key || key === "eq." + d.key)));
      }
      snapshotReads++;
      return Response.json([{ period: "all", value: 100, id: 1 }]);
    }) as typeof fetch;
    const staff = new ToolContext(1);
    const list = await executeTool("get_metric", {}, staff);
    assertStringIncludes(list.content, "students_reached");
    assert(!list.content.includes("ad_grants"));
    assert((await executeTool("get_metric", { key: "ad_grants", isDirector: true }, staff)).isError);
    assertEquals(snapshotReads, 0);
    const director = new ToolContext(1);
    director.isDirector = true;
    assert(!(await executeTool("get_metric", { key: "ad_grants" }, director)).isError);
    assertEquals(snapshotReads, 1);
    assert(requiresDirector(readSourceMap(director.sources)[0]));
    assert(!requiresDirector(readSourceMap(staff.sources)[0]));
    assert(requiresDirector({ ...director.sources[0], audience: undefined }));
  } finally {
    globalThis.fetch = saved;
    env.forEach((k, i) => prior[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, prior[i]!));
  }
});

Deno.test("summary retries distinguish provider outages from rejected records", () => {
  for (const status of [401, 402, 403, 408, 429, 500, 503, 529]) assert(providerUnavailable({ status }));
  assert(providerUnavailable({ status: 400, message: "Your credit balance is too low" }));
  assert(providerUnavailable(new Error("billing_error")));
  assert(!providerUnavailable({ status: 400, message: "Invalid input" }));
  assert(!providerUnavailable(new Error("Incomplete summary: max_tokens")));
});

Deno.test("summary failures defer retries without resetting stale or generated_at", () => {
  assertEquals(SUMMARY_ATTEMPTS, 4);
  for (const [n, hours] of [1, 4, 24].entries()) {
    const patch = summaryFailure(n, "failed", 0);
    assertEquals(patch.attempt_count, n + 1);
    assertEquals(Date.parse(patch.retry_after), hours * 3600000);
    assert(!("stale" in patch) && !("generated_at" in patch));
  }
});
