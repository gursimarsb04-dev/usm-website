import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { cleanResults, handlePosts, richText } from "../usm-marketing/posts.ts";

const ORG = "00000000-0000-4000-8000-000000000001";
const DS = "43bba3cd-3947-816d-9f21-000b2b9dac06";
const ID = "441ba3cd-3947-8192-a953-f4709474965e";
const rt = (s: string) => ({ rich_text: [{ plain_text: s }] });

// deno-lint-ignore no-explicit-any
type Any = any;

function world(o: { role?: string; org?: string; reviewer?: boolean; status?: string; sikhi?: boolean; copy?: string; ds?: string; logFails?: boolean; termHit?: boolean } = {}) {
  const page: Any = {
    id: ID, url: "https://app.notion.com/p/x", parent: { type: "data_source_id", data_source_id: o.ds ?? DS },
    properties: {
      Title: { title: [{ plain_text: "SSA Sunday" }] }, Status: { status: { name: o.status ?? "Draft" } },
      Platform: { select: { name: "Instagram" } }, Copy: rt(o.copy ?? "Hello"), "Needs Sikhi review": { checkbox: !!o.sikhi },
      "Notes / Lesson": rt(""),
    },
  };
  const calls: Any[] = [];
  const inserts: Record<string, Any[]> = { activity: [], approvals: [] };
  const deps: Any = {
    notion: (method: string, path: string, body?: Any) => {
      calls.push({ method, path, body });
      if (path.endsWith("/query")) return Promise.resolve({ results: [page], has_more: false });
      if (method === "PATCH") {
        for (const [k, v] of Object.entries(body.properties as Record<string, Any>)) {
          page.properties[k] = v.rich_text ? { rich_text: v.rich_text.map((t: Any) => ({ plain_text: t.text.content })) } : v;
        }
      }
      return Promise.resolve(structuredClone(page));
    },
    db: {
      auth: { getUser: (t: string) => Promise.resolve(t === "good" ? { data: { user: { id: "u1", email: "d@x.org" } } } : { data: { user: null }, error: { message: "bad jwt" } }) },
      rpc: () => Promise.resolve({ data: !!o.termHit, error: null }),
      from: (t: string) => {
        const q: Any = {
          select: () => q, eq: () => q,
          maybeSingle: () => Promise.resolve({
            data: t === "profiles" ? { full_name: "Test Director", role: o.role ?? "director", org_id: o.org ?? ORG } : o.reviewer ? { role: "sikhi" } : null,
            error: null,
          }),
          insert: (r: Any) => {
            if (o.logFails) return Promise.resolve({ error: { message: "nope" } });
            inserts[t].push(r);
            return Promise.resolve({ error: null });
          },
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
  return { send, calls, inserts, page };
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
  assertEquals(d.calls[0].body.filter.and[1].or.length, 2, "undated rows stay in a date range");
  const v = world({ role: "sevadaar", reviewer: true });
  await v.send({ action: "list" });
  assertEquals(v.calls[0].body.filter.and, [{ property: "Needs Sikhi review", checkbox: { equals: true } }]);
});

Deno.test("approve updates Notion and logs who did it", async () => {
  const w = world();
  const r = await w.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals([r.status, r.body.post.status, r.body.logged], [200, "Approved", true]);
  assertStringIncludes(w.inserts.activity[0].summary, "Test Director approved");
  assertEquals([w.inserts.activity[0].actor_id, w.inserts.approvals[0].status, w.inserts.approvals[0].decided_by], ["u1", "applied", "u1"]);
});

Deno.test("Sikhi rows: a director alone cannot approve, or skip ahead to scheduled or posted", async () => {
  const w = world({ sikhi: true });
  const r = await w.send({ action: "approve", id: ID, base_copy: "Hello" });
  assertEquals(r.status, 403);
  assertStringIncludes(r.body.error, "Sikhi reviewer");
  assertEquals((await w.send({ action: "schedule", id: ID })).status, 409);
  assertEquals((await w.send({ action: "posted", id: ID })).status, 409);
  assert(!w.calls.some((c) => c.method === "PATCH"));
  const ok = world({ sikhi: true, role: "sevadaar", reviewer: true });
  assertEquals((await ok.send({ action: "approve", id: ID, base_copy: "Hello" })).body.post.status, "Approved");
  assertEquals(ok.inserts.approvals[0].sikhi_signed_off_by, "u1");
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
  assertEquals((await world({ status: "Approved" }).send({ action: "posted", id: ID, link: "javascript:alert(1)" })).status, 400);
  assertEquals((await world({ status: "Posted" }).send({ action: "results", id: ID, results: { reach: -1 } })).status, 400);
  assert(!w.calls.some((c) => c.method === "PATCH"));
});

Deno.test("posted, results and notes land in the right properties", async () => {
  const w = world({ status: "Approved" });
  await w.send({ action: "posted", id: ID, link: "https://www.instagram.com/p/abc" });
  assertEquals(w.calls.at(-1).body.properties, { Status: { status: { name: "Posted" } }, "Post link": { url: "https://www.instagram.com/p/abc" } });
  await w.send({ action: "results", id: ID, results: { reach: "1,200", clicks: 4, saves: "" } });
  assertEquals(w.calls.at(-1).body.properties, { Reach: { number: 1200 }, "Link clicks": { number: 4 }, Saves: { number: null } });
  const n = world();
  const r = await n.send({ action: "request_changes", id: ID, note: "Shorter hook" });
  assertStringIncludes(r.body.post.notes, "Test Director asked for changes: Shorter hook");
  assertEquals(n.inserts.approvals[0].status, "rejected");
});

Deno.test("a log failure is reported without undoing the change", async () => {
  const r = await world({ logFails: true }).send({ action: "drop", id: ID });
  assertEquals([r.status, r.body.post.status, r.body.logged], [200, "Dropped", false]);
});

Deno.test("long copy splits under Notion's limit without breaking an emoji", () => {
  const s = "a".repeat(1899) + "🙏" + "b".repeat(2500);
  const parts = richText(s).map((t) => t.text.content as string);
  assertEquals(parts.join(""), s);
  assert(parts.every((p) => p.length <= 1900 && !/[\ud800-\udbff]$/.test(p)));
  assertEquals(cleanResults({ reach: 0 }), { reach: 0 });
});
