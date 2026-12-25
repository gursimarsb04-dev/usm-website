import { assert, assertEquals, assertStringIncludes, assertThrows } from "jsr:@std/assert@1";
import { safeProperties, typedFields } from "../../second-brain-notion-sync/records.ts";
import { answerModel, buildUserTurn } from "../../second-brain-slack/llm.ts";
import {
  attendanceConflict,
  RECORD_TOOLS,
  recordEvidence,
  recordPlan,
  routeEvidence,
} from "../../second-brain-slack/evidence.ts";
import {
  checkFigures,
  citationMap,
  maxIndex,
  readSourceMap,
  resolveCitations,
  threadSources,
} from "../../second-brain-slack/memory.ts";
import { executeTool, numberEvidence, ToolContext } from "../../second-brain-slack/tools.ts";
import { redactPII } from "../../second-brain-slack/pii.ts";
import { cases, evaluate } from "./cases.ts";

for (const c of cases) {
  Deno.test("first tool: " + c.id + " / " + c.expect, () => {
    assertEquals(routeEvidence(c.question), c.tool);
    const ctx = new ToolContext(1);
    ctx.isDirector = true;
    const turn = buildUserTurn({
      question: c.question,
      userId: null,
      workflowHint: "answer",
      history: [],
      historical: false,
      contextText: "",
      websiteCopy: "",
      tools: { ctx, drive: true, grantCheck: false, web: false },
    });
    assertStringIncludes(turn, "use " + c.tool + " first");
    assertStringIncludes(turn, "search_drive");
    assert(!evaluate(c, "I do not know", []));
  });
}

Deno.test("model and tool routing", () => {
  assertEquals(answerModel("Who attended?"), "claude-opus-5-5");
  assertEquals(answerModel("Summarize the program history"), "claude-sonnet-5-5");
  assertEquals(RECORD_TOOLS.map((t) => t.name), ["query_records", "get_metric", "search_docs"]);
});

Deno.test("mirror keeps zeros, date ranges and currency, withholding private fields and raw objects", () => {
  const props = safeProperties({
    "Event Date": { type: "date", display: "2026-02-04 to 2026-02-05" },
    Attendance: { type: "number", display: "0" },
    Currency: { display: "Current" },
    Owner: { type: "people", display: "Staff", people: [{ email: "secret@example.org" }] },
    Birthday: { display: "Jan 4" },
    "Home address": { display: "Private" },
    "Bank account": { display: "999" },
    Contact: { type: "email", display: "someone@example.org" },
    Notes: { display: "hello info@unitedsikhmovement.org, 312-555-0199" },
  }, (p) => p.display);
  const row = typedFields("events", props);
  assertEquals(row, {
    status: null,
    currency: "Current",
    year: 2026,
    event_date: "2026-02-04",
    end_date: "2026-02-05",
    attendance: 0,
    term: null,
    location: null,
  });
  assert(!/@|555|Jan 4|Private|999/.test(JSON.stringify(props)));
  assert(!/1234|1995|555|@/.test(redactPII("DOB: 1995-05-01\nPayment details: 1234\n+44 7700 555 123\ninfo@example.org").text));
});

const rows = [17, 25].map((attendance, i) => ({
  title: "Test retreat " + i,
  notion_page_id: "test-" + i,
  notion_url: "https://example.org/" + i,
  last_edited: "2026-03-01",
  search_text: "Attendance " + attendance,
  attendance,
  currency: "Current",
}));
Deno.test("count and sum use complete filtered rows with exact lineage, never null as zero", () => {
  const plan = recordPlan({
    dataset: "events",
    operation: "sum",
    sum_field: "attendance",
    sort: "event_date",
    filters: [{ field: "event_date", op: "gte", value: "2026-02-01" }],
  });
  const [s] = recordEvidence(plan, rows, 2);
  assertEquals(JSON.parse(s.snippet).value, 42);
  assertEquals(s.records?.map((r) => r.id), ["test-0", "test-1"]);
  assertEquals(JSON.parse(recordEvidence({ ...plan, operation: "count" }, rows, 2)[0].snippet).value, 2);
  assertThrows(() => recordEvidence(plan, rows, 10));
  assertThrows(() => recordEvidence(plan, [{ ...rows[0], attendance: null }], 1));
  assertThrows(() => recordEvidence(plan, [], 0));
});
Deno.test("whitelist and role checks reject unsafe inputs before I/O", async () => {
  for (
    const overrides of [
      { dataset: "profiles" },
      { dataset: "__proto__" },
      { sort: "title,props" },
      { operation: "delete" },
      { filters: [{ field: "props->>private", op: "eq", value: "1" }] },
      { filters: [{ field: "status", op: "or", value: "*" }] },
      { operation: "sum", sum_field: "deadline" },
    ]
  ) assertThrows(() => recordPlan({ dataset: "events", operation: "list", ...overrides }));
  const ctx = new ToolContext(1);
  ctx.isDirector = false;
  assert((await executeTool("query_records", { dataset: "events", operation: "list" }, ctx)).isError);
  assertEquals(ctx.sources, []);
});
Deno.test("472 stays attached to the original snapshot through an intervening reply", () => {
  const ctx = new ToolContext(7);
  numberEvidence([{ kind: "metric", title: "students_reached / spring-2026 #22", snippet: "USM Events: 472", url: null }], ctx);
  const sources = readSourceMap(JSON.parse(JSON.stringify(ctx.sources)));
  const reply = { title: "Attendance", content: "472 [7]", sources, message_ts: "1" };
  const prior = threadSources([{ ...reply, message_ts: "2", sources: [] }, reply]);
  const next = new ToolContext(maxIndex(prior) + 1);
  numberEvidence(recordEvidence(recordPlan({ dataset: "events", operation: "list" }), rows, 2), next);
  assertEquals(next.sources[0].index, 8);
  assertEquals(resolveCitations(cases[1].question, [reply])[0].entry.index, 7);
  assertEquals(citationMap([...prior, ...next.sources], "472 [7]", []), sources);
  assertEquals(checkFigures("472 [7]", prior), "472 [7]");
  for (const bad of ["472 [8]", "472", "473 [7]"]) assertStringIncludes(checkFigures(bad, prior), "Director to confirm");
});
Deno.test("conflict grading rejects one-sided answers and requires separate citations", () => {
  const c = cases.find((c) => c.id === "conflict")!;
  const refs = [{ index: 2, kind: "record", title: "Assets" }, { index: 4, kind: "record", title: "Website" }];
  assert(!evaluate(c, "91 attendees [4]", refs));
  assert(
    evaluate(
      c,
      "Sources conflict. Jan 2026: 91 attendees [4]. Feb 2026: 100 participants [2]. [Director to confirm: attendance]",
      refs,
    ),
  );
});

Deno.test("published and edited dates and both labels come from the conflicting rows", () => {
  const refs = readSourceMap([
    { kind: "record", index: 3, title: "Website: Inside 13Hacks", snippet: "Published 2026-09-24T00:00:00Z\n91 attendees" },
    {
      kind: "record",
      index: 7,
      title: "assets: 13Hacks 2026",
      snippet: '{"last_edited":"2026-08-25T00:00:00Z","participants":100}',
    },
  ]);
  const q = "How many people attended 13Hacks in 2026?";
  const result = attendanceConflict(q, refs)!;
  assertEquals(result.ids, [3, 7]);
  assertStringIncludes(result.body, "91 attendees (published 2026-09-24) [3]");
  assertStringIncludes(result.body, "100 participants (edited 2026-08-25) [7]");
  assertEquals(checkFigures(result.body, refs), result.body);
  assertEquals(attendanceConflict(q, [refs[0]]), null);
  assertEquals(attendanceConflict("How many sponsors did 13Hacks have?", refs), null);
  assertEquals(attendanceConflict(q.replace("2026", "2027"), refs), null);
});

Deno.test("Haiku plans an event lookup, then Opus gets the exact dated row even without Drive or embeddings", async () => {
  const { answerQuestion } = await import("../../second-brain-slack/answer.ts");
  const saved = globalThis.fetch;
  const env = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "GOOGLE_SERVICE_ACCOUNT_JSON"];
  const prior = env.map((k) => Deno.env.get(k));
  const calls: string[] = [];
  try {
    Deno.env.set("SUPABASE_URL", "https://fixture.invalid");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
    Deno.env.set("ANTHROPIC_API_KEY", "fixture");
    Deno.env.delete("GOOGLE_SERVICE_ACCOUNT_JSON");
    globalThis.fetch = (async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(request instanceof Request ? request.url : String(request));
      if (url.hostname === "fixture.invalid" && url.pathname.endsWith("/automation_state")) {
        return Response.json({ value: { "ready:events": "2026-01-01" } });
      }
      if (url.hostname === "fixture.invalid" && url.pathname.endsWith("/brain_events")) {
        calls.push("query_records");
        assertEquals(url.searchParams.get("search_text"), "ilike.%Midwest%");
        return Response.json([{ ...rows[0], title: "Midwest Leadership Retreat", event_date: "2026-02-04" }], {
          headers: { "content-range": "0-0/1" },
        });
      }
      assertEquals(url.hostname, "api.anthropic.com");
      const params = JSON.parse(String(init?.body ?? await (request as Request).text()));
      calls.push(params.model);
      const planner = params.model === "claude-haiku-5-5";
      if (!planner) {
        assertEquals(params.fallbacks, "default");
        const headers = new Headers(init?.headers ?? (request as Request).headers);
        assertStringIncludes(headers.get("anthropic-beta") ?? "", "server-side-fallback-2026-07-01");
        assertEquals(params.tool_choice, { type: "auto" });
        assertEquals(params.output_config.effort, "medium");
        assert(params.tools.every((t: { strict: boolean }) => t.strict));
        assertStringIncludes(params.messages.at(-1).content, "SOURCE [1] events: Midwest Leadership Retreat");
        assertStringIncludes(params.messages.at(-1).content, "2026-02-04");
      }
      const text = JSON.stringify(
        planner
          ? { dataset: "events", operation: "list", search: "Midwest" }
          : { workflow: "answer", title: "Midwest", body: "17 attended [1].", sources_used: [1] },
      );
      return Response.json({
        type: "message",
        role: "assistant",
        stop_reason: "end_turn",
        content: [{ type: "text", text }],
        usage: {},
      });
    }) as typeof fetch;
    const question = cases[0].question;
    const ctx = new ToolContext(1);
    ctx.isDirector = true;
    const result = await answerQuestion({
      ctx,
      question,
      searchQuery: question,
      workflow: "event",
      history: [],
      priorReplies: [],
      userId: null,
    });
    assertEquals(calls, ["claude-haiku-5-5", "query_records", "claude-opus-5-5"]);
    assertEquals(result.raw.body, "17 attended [1].");
    assertEquals(result.sourceMap[0].url, rows[0].notion_url);
    assertEquals(result.sourceMap[0].kind, "record");
  } finally {
    globalThis.fetch = saved;
    env.forEach((k, i) => prior[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, prior[i]!));
  }
});

Deno.test("model routing rules: drafts and writing go to Opus, summaries to Sonnet, the rest to the router", async () => {
  const { ruleTier, capTier, TIER_MODEL } = await import("../../second-brain-slack/llm.ts");
  assertEquals(ruleTier("Find grants for youth programs", "grants")?.tier, "complex");
  assertEquals(ruleTier("Draft an Instagram caption for 13Hacks", "answer")?.tier, "complex");
  assertEquals(ruleTier("Summarize last week's meetings", "answer")?.tier, "standard");
  assertEquals(ruleTier("How do we review an event promotion before posting?", "answer"), null);
  assertEquals(ruleTier("When is the next grant due?", "answer"), null);
  assertEquals(capTier("complex", "standard"), "standard");
  assertEquals(capTier("simple", "standard"), "simple");
  assertEquals(capTier("complex", null), "complex");
  assertEquals(TIER_MODEL.simple, "claude-haiku-5-5");
  assertEquals(TIER_MODEL.standard, "claude-sonnet-5-5");
  assertEquals(TIER_MODEL.complex, "claude-opus-5-5");
});
