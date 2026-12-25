import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { cleanResults, handlePosts, richText } from "../usm-marketing/posts.ts";

const ORG = "00000000-0000-4000-8000-000000000001";
const DS = "43bba3cd-3947-816d-9f21-000b2b9dac06";
const ID = "441ba3cd-3947-8192-a953-f4709474965e";
const rt = (s: string) => ({ rich_text: [{ plain_text: s }] });

// deno-lint-ignore no-explicit-any
type Any = any;

/** Enough of a table for content_post_changes: filters, the one-open-row index, insert/update/delete. */
function table(rows: Any[], o: { insertFails?: boolean; updateFails?: boolean }) {
  return () => {
    let op: Any = { kind: "select" };
    const tests: ((r: Any) => boolean)[] = [];
    const run = () => {
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (op.kind === "insert") {
        if (o.insertFails) return { data: null, error: { message: "down" } };
        if (rows.some((r) => r.post_id === op.row.post_id && r.state === "started")) return { data: null, error: { code: "23505", message: "dup" } };
        const row = { id: "c" + (rows.length + 1), state: "started", created_at: new Date().toISOString(), ...op.row };
        rows.push(row);
        return { data: row, error: null };
      }
      if (op.kind === "update") {
        if (o.updateFails && op.row.summary) return { data: null, error: { message: "down" } };
        hit.forEach((r) => Object.assign(r, op.row));
      }
      if (op.kind === "delete") hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      return { data: hit, error: null };
    };
    const one = () => {
      const r = run();
      return Promise.resolve({ ...r, data: Array.isArray(r.data) ? r.data.at(-1) ?? null : r.data });
    };
    const q: Any = {
      select: () => q, order: () => q, limit: () => q, single: one, maybeSingle: one,
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      lt: (k: string, v: string) => (tests.push((r) => r[k] < v), q),
      insert: (row: Any) => ((op = { kind: "insert", row }), q),
      update: (row: Any) => ((op = { kind: "update", row }), q),
      delete: () => ((op = { kind: "delete" }), q),
      then: (f: Any, g: Any) => Promise.resolve(run()).then(f, g),
    };
    return q;
  };
}

type Opts = {
  role?: string; org?: string; reviewer?: boolean; status?: string; sikhi?: boolean; copy?: string; ds?: string; termHit?: boolean;
  insertFails?: boolean; updateFails?: boolean; finishFails?: boolean; changes?: Any[]; duringPatch?: (page: Any) => void; patchError?: string;
};
function world(o: Opts = {}) {
  const page: Any = {
    id: ID, url: "https://app.notion.com/p/x", parent: { type: "data_source_id", data_source_id: o.ds ?? DS },
    properties: {
      Title: { title: [{ plain_text: "SSA Sunday" }] }, Status: { status: { name: o.status ?? "Draft" } },
      Platform: { select: { name: "Instagram" } }, Copy: rt(o.copy ?? "Hello"), "Needs Sikhi review": { checkbox: !!o.sikhi },
      "Notes / Lesson": rt(""),
    },
  };
  const calls: Any[] = [];
  const changes: Any[] = o.changes ?? [];
  const from = table(changes, o);
  let patched = 0;
  const deps: Any = {
    notion: async (method: string, path: string, body?: Any) => {
      calls.push({ method, path, body, logged: structuredClone(changes.at(-1)) });
      await new Promise((r) => setTimeout(r, 1));
      if (path.endsWith("/query")) return { results: [page], has_more: false };
      if (method === "PATCH") {
        if (o.patchError) throw new Error(o.patchError);
        if (!patched++) o.duringPatch?.(page);
        for (const [k, v] of Object.entries(body.properties as Record<string, Any>)) {
          page.properties[k] = v.rich_text ? { rich_text: v.rich_text.map((t: Any) => ({ plain_text: t.text.content })) } : v;
        }
      }
      return structuredClone(page);
    },
    db: {
      auth: { getUser: (t: string) => Promise.resolve(t === "good" ? { data: { user: { id: "u1", email: "d@x.org" } } } : { data: { user: null }, error: { message: "bad jwt" } }) },
      rpc: (fn: string, a: Any) => {
        if (fn === "needs_sikhi_review") return Promise.resolve({ data: !!o.termHit, error: null });
        if (o.finishFails) return Promise.resolve({ error: { message: "down" } });
        const c = changes.find((x) => x.id === a.p_id);
        if (c?.state === "started") Object.assign(c, { state: a.p_state, error: a.p_error });
        return Promise.resolve({ error: null });
      },
      from: (t: string) => {
        if (t === "content_post_changes") return from();
        const q: Any = {
          select: () => q, eq: () => q,
          maybeSingle: () => Promise.resolve({
            data: t === "profiles" ? { full_name: "Test Director", role: o.role ?? "director", org_id: o.org ?? ORG } : o.reviewer ? { role: "sikhi" } : null,
            error: null,
          }),
          then: (f: Any) => Promise.resolve({ count: o.reviewer ? 1 : 0 }).then(f),
        };
        return q;
      },
    },
  };
  const send = async (body: unknown, token = "good") => {
    const res = await handlePosts(new Request("https://x/functions/v1/usm-marketing/posts", { method: "POST", headers: token ? { Authorization: "Bearer " + token } : {} }), JSON.stringify(body), deps);
    return { status: res.status, body: await res.json() };
  };
  const patches = () => calls.filter((c) => c.method === "PATCH");
  return { send, calls, patches, changes, page };
}

Deno.test("only a signed-in USM director or Sikhi reviewer gets in", async () => {
  assertEquals((await world().send({ action: "list" }, "")).status, 401);
  assertEquals((await world().send({ action: "list" }, "forged")).status, 401);
  assertEquals((await world({ role: "sevadaar" }).send({ action: "list" })).status, 403);
  assertEquals((await world({ org: "11111111-0000-4000-8000-000000000001" }).send({ action: "list" })).status, 403);
  const w = world({ role: "sevadaar" });
  await w.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals(w.calls.length, 0, "Notion is never called for someone without access");
});

Deno.test("a director lists with filters; a reviewer only ever sees gated rows", async () => {
  const d = world();
  const r = await d.send({ action: "list", platform: "Instagram", from: "2026-12-01" });
  assertEquals([r.status, r.body.posts[0].title, r.body.viewer.director, r.body.sikhi_reviewers], [200, "SSA Sunday", true, 0]);
  assertEquals(d.calls[0].body.filter.and[1].or, [
    { property: "Publish Date", date: { on_or_after: "2026-11-30" } }, // a day wider, for times near midnight
    { property: "Publish Date", date: { is_empty: true } },
  ]);
  const v = world({ role: "sevadaar", reviewer: true });
  await v.send({ action: "list" });
  assertEquals(v.calls[0].body.filter.and, [{ property: "Needs Sikhi review", checkbox: { equals: true } }]);
});

Deno.test("approve updates Notion and logs who did it", async () => {
  const w = world();
  const r = await w.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals([r.status, r.body.post.status, r.body.logged], [200, "Approved", true]);
  assertEquals(w.changes.map((c) => [c.actor_id, c.action, c.summary, c.state, c.from_status, c.to_status, c.copy_after]),
    [["u1", "approve", 'approved "SSA Sunday"', "done", "Draft", "Approved", "Hello"]]);
  const at = w.patches()[0].logged;
  assertEquals([at.state, at.actor_id, at.to_status, at.copy_after], ["started", "u1", "Approved", "Hello"], "the full record exists before Notion changes");
});

Deno.test("Sikhi rows: a director alone cannot approve, or skip ahead to scheduled or posted", async () => {
  const w = world({ sikhi: true });
  const r = await w.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals(r.status, 403);
  assertStringIncludes(r.body.error, "Sikhi reviewer");
  assertEquals((await w.send({ action: "schedule", id: ID, base_copy: "Hello" })).status, 409);
  assertEquals((await w.send({ action: "posted", id: ID, base_copy: "Hello" })).status, 409);
  assertEquals(w.changes, [], "a refusal leaves no open row behind");
  assert(!w.calls.some((c) => c.method === "PATCH"));
  const ok = world({ sikhi: true, role: "sevadaar", reviewer: true });
  assertEquals((await ok.send({ action: "approve", id: ID, base_copy: "Hello" })).body.post.status, "Approved");
  assertEquals([ok.changes[0].gated, ok.changes[0].sikhi_ok], [true, true]);
  assertEquals((await ok.send({ action: "drop", id: ID })).status, 403, "reviewers only approve or request changes");
  assertEquals((await world({ role: "sevadaar", reviewer: true }).send({ action: "approve", id: ID, base_copy: "Hello" })).status, 403, "not on ordinary posts");
});

Deno.test("editing approved copy cannot slip past the Sikhi gate", async () => {
  const gated = world({ sikhi: true, status: "Approved" });
  const r = await gated.send({ action: "edit_copy", id: ID, base_copy: "Hello", copy: "New" });
  assertEquals([r.body.post.status, r.body.sent_back], ["Draft", true]);
  const term = world({ status: "Scheduled", termHit: true });
  const t = await term.send({ action: "edit_copy", id: ID, base_copy: "Hello", copy: "A shabad" });
  assertEquals([t.body.post.status, t.body.post.needs_sikhi_review], ["Draft", true]);
  const plain = await world({ status: "Approved" }).send({ action: "edit_copy", id: ID, base_copy: "Hello", copy: "New" });
  assertEquals([plain.body.post.status, plain.body.post.copy], ["Approved", "New"]);
});

Deno.test("stale copy, foreign pages and bad input are refused before any write", async () => {
  const w = world();
  assertEquals((await w.send({ action: "approve", id: ID, base_copy: "Older" })).status, 409);
  assertEquals((await w.send({ action: "request_changes", id: ID })).status, 400);
  assertEquals((await w.send({ action: "constructor", id: ID })).status, 400);
  assertEquals((await w.send({ action: "approve", id: "../users/me" })).status, 400);
  assertEquals((await world({ ds: "11111111-3947-816d-9f21-000b2b9dac06" }).send({ action: "drop", id: ID })).status, 404);
  assertEquals((await world({ status: "Approved" }).send({ action: "posted", id: ID, base_copy: "Hello", link: "javascript:alert(1)" })).status, 400);
  assertEquals((await world({ status: "Posted" }).send({ action: "results", id: ID, results: { reach: -1 } })).status, 400);
  assert(!w.calls.some((c) => c.method === "PATCH"));
});

Deno.test("posted, results and notes land in the right properties", async () => {
  const w = world({ status: "Approved" });
  await w.send({ action: "posted", id: ID, base_copy: "Hello", link: "https://www.instagram.com/p/abc" });
  assertEquals(w.calls.at(-1).body.properties, { Status: { status: { name: "Posted" } }, "Post link": { url: "https://www.instagram.com/p/abc" } });
  await w.send({ action: "results", id: ID, results: { reach: "1,200", clicks: 4, saves: "" } });
  assertEquals(w.calls.at(-1).body.properties, { Reach: { number: 1200 }, "Link clicks": { number: 4 }, Saves: { number: null } });
  const n = world();
  const r = await n.send({ action: "request_changes", id: ID, note: "Shorter hook" });
  assertStringIncludes(r.body.post.notes, "Test Director asked for changes: Shorter hook");
  assertEquals([n.changes[0].note, n.changes[0].summary], ["Shorter hook", 'asked for changes to "SSA Sunday"']);
});

Deno.test("no log, no change", async () => {
  for (const o of [{ insertFails: true }, { updateFails: true }]) {
    const w = world(o);
    const r = await w.send({ action: "drop", id: ID });
    assertEquals([r.status, w.patches().length, w.changes.length], [503, 0, 0]);
    assertStringIncludes(r.body.error, "nothing was saved");
  }
  const late = world({ finishFails: true });
  const r = await late.send({ action: "drop", id: ID });
  assertEquals([r.status, r.body.logged, late.changes[0].state, late.changes[0].summary], [200, false, "started", 'dropped "SSA Sunday"']);
});

Deno.test("an edit cannot land between a review and its approval", async () => {
  // Both start from the same Draft at the same moment: one runs, the other is told to wait.
  const w = world();
  const [edit, approve] = await Promise.all([
    w.send({ action: "edit_copy", id: ID, base_copy: "Hello", copy: "A shabad nobody reviewed" }),
    w.send({ action: "approve", id: ID, base_copy: "Hello" }),
  ]);
  assertEquals([edit.status, approve.status].sort(), [200, 409]);
  // Afterwards the approver is still holding the old copy.
  assertEquals((await w.send({ action: "approve", id: ID, base_copy: "Hello" })).status, 409);

  // Typed straight into Notion while the approval is being written: the status goes back.
  const n = world({ duringPatch: (p) => (p.properties.Copy = rt("Changed underneath")) });
  const r = await n.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals([r.status, n.page.properties.Status.status.name, n.changes[0].state], [409, "Draft", "failed"]);
});

Deno.test("ticking the Sikhi box while a change is being saved wins", async () => {
  const tick = (p: Any) => (p.properties["Needs Sikhi review"] = { checkbox: true });
  for (const [status, action, back] of [["Draft", "approve", "Draft"], ["Idea", "approve", "Idea"], ["Approved", "schedule", "Draft"], ["Scheduled", "posted", "Draft"]]) {
    const w = world({ status, duringPatch: tick });
    const r = await w.send({ action, id: ID, base_copy: "Hello" });
    assertEquals([r.status, w.page.properties.Status.status.name, w.changes[0].state], [409, back, "failed"], action);
    assertStringIncludes(r.body.error, "marked for Sikhi review");
  }
  const e = world({ status: "Approved", duringPatch: tick });
  const r = await e.send({ action: "edit_copy", id: ID, base_copy: "Hello", copy: "New" });
  assertEquals([r.status, r.body.sent_back, r.body.post.status, r.body.post.copy], [200, true, "Draft", "New"]);
  assertEquals([e.changes[0].to_status, e.changes[0].gated], ["Draft", true]);
  // Copy changing underneath a scheduled post does not leave it Approved either.
  const c = world({ status: "Approved", duringPatch: (p) => (p.properties.Copy = rt("Other")) });
  await c.send({ action: "schedule", id: ID, base_copy: "Hello" });
  assertEquals(c.page.properties.Status.status.name, "Draft");
});

Deno.test("a gated post is only scheduled or posted with the copy a reviewer approved", async () => {
  const approved = (copy: string) => [{ id: "c0", post_id: ID, state: "done", sikhi_ok: true, copy_after: copy, created_at: "2026-12-01" }];
  const ok = await world({ sikhi: true, status: "Approved", changes: approved("Hello") }).send({ action: "schedule", id: ID, base_copy: "Hello" });
  assertEquals(ok.body.post.status, "Scheduled");
  for (const [status, action] of [["Approved", "schedule"], ["Scheduled", "posted"]]) {
    const changed = world({ sikhi: true, status, copy: "New words", changes: approved("Hello") });
    assertEquals((await changed.send({ action, id: ID, base_copy: "New words" })).status, 409);
    assertEquals((await world({ sikhi: true, status }).send({ action, id: ID, base_copy: "Hello" })).status, 409, "approved in Notion only");
    assertEquals(changed.patches().length, 0);
  }
});

Deno.test("Sikhi terms nobody flagged raise the flag instead of going through", async () => {
  for (const [status, action] of [["Draft", "approve"], ["Approved", "schedule"], ["Scheduled", "posted"]]) {
    const w = world({ status, termHit: true });
    const r = await w.send({ action, id: ID, base_copy: "Hello" });
    assertEquals([r.body.flagged, r.body.post.status, r.body.post.needs_sikhi_review, w.changes[0].action], [true, "Draft", true, "flag_sikhi"]);
  }
});

Deno.test("a crashed change stops blocking the post, and an unclear Notion answer is kept as unconfirmed", async () => {
  const w = world({ changes: [{ id: "c0", post_id: ID, state: "started", created_at: "2026-12-01T00:00:00Z" }] });
  assertEquals((await w.send({ action: "drop", id: ID })).status, 200);
  assertEquals(w.changes.map((c) => c.state), ["unconfirmed", "done"]);
  const cut = world({ patchError: "connection reset" });
  assertEquals((await cut.send({ action: "drop", id: ID })).status, 502);
  assertEquals(cut.changes[0].state, "unconfirmed");
  const refused = world({ patchError: "notion 400 validation_error: x" });
  await refused.send({ action: "drop", id: ID });
  assertEquals(refused.changes[0].state, "failed");
});

Deno.test("long copy splits under Notion's limit without breaking an emoji", () => {
  const s = "a".repeat(1899) + "🙏" + "b".repeat(2500);
  const parts = richText(s).map((t) => t.text.content as string);
  assertEquals(parts.join(""), s);
  assert(parts.every((p) => p.length <= 1900 && !/[\ud800-\udbff]$/.test(p)));
  assertEquals(cleanResults({ reach: 0 }), { reach: 0 });
});
