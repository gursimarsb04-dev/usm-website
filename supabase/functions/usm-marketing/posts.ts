// Portal route: POST /functions/v1/usm-marketing/posts
// Authorization: Bearer <the signed-in person's Supabase access token>
//
// Lets /portal/drafts read and change the Notion Content Calendar without NOTION_API_KEY leaving
// Supabase. The token is checked with the Supabase auth API, then the profile decides:
//   director                 every action, except approving a post that needs Sikhi review
//   Sikhi reviewer           list, approve and request changes on posts that need Sikhi review
//   anyone else              403
// A post that needs Sikhi review can only reach Approved through someone in approval_reviewers, and
// editing its copy afterwards sends it back to Draft unless the editor is a reviewer. It can only be
// scheduled or posted while its copy is exactly what a reviewer approved. Copy that uses one of the
// website's Sikhi terms (needs_sikhi_review, migration 021) gets the flag even if nobody ticked it.
//
// Order of every change (content_post_changes, migration 032):
//   1. insert a 'started' row. A unique index allows one per post, so changes to a post run one at a time.
//   2. read the post and check the rules, then write who, what and which copy to that row.
//   3. change Notion.
//   4. finish_content_post_change() closes the row and logs to activity and approvals.
// If 1 or 2 cannot be written, Notion is not touched.
//
// Body: { action, id?, base_copy?, note?, copy?, link?, results?, platform?, from?, to?, sikhi?, status? }

const CALENDAR_DS = "43bba3cd-3947-816d-9f21-000b2b9dac06";
const USM_ORG = "00000000-0000-4000-8000-000000000001";
const STATUSES = ["Idea", "Draft", "Approved", "Scheduled", "Posted", "Dropped"];
const RESULT_FIELDS = { reach: "Reach", shares: "Shares", saves: "Saves", clicks: "Link clicks", signups: "Signups" } as const;
type ResultKey = keyof typeof RESULT_FIELDS;
const MAX_COPY = 20_000;
const MAX_NOTE = 1_000;
const MAX_ROWS = 500;

/** Which statuses each action may start from. */
const FROM: Record<string, string[]> = {
  approve: ["Idea", "Draft"],
  request_changes: ["Idea", "Draft", "Approved", "Scheduled"],
  edit_copy: ["Idea", "Draft", "Approved", "Scheduled"],
  schedule: ["Approved"],
  posted: ["Approved", "Scheduled"],
  set_link: ["Posted"],
  results: ["Posted"],
  drop: ["Idea", "Draft", "Approved", "Scheduled"],
  restore: ["Dropped"],
};
const REVIEWER_ACTIONS = ["list", "approve", "request_changes"];

// deno-lint-ignore no-explicit-any
type Any = any;

export interface PostsDeps {
  /** Service-role Supabase client. */
  db: Any;
  /** Notion REST call (method, path under /v1, body); throws on a non-2xx answer. */
  notion: (method: string, path: string, body?: unknown) => Promise<Any>;
}

export interface Post {
  id: string; url: string; title: string; status: string; platform: string; format: string; pillar: string;
  date: string | null; copy: string; asset_link: string | null; tracking_link: string | null; post_link: string | null;
  needs_sikhi_review: boolean; collab: string; notes: string; drafted_by: string; tier: string;
  reach: number | null; shares: number | null; saves: number | null; clicks: number | null; signups: number | null;
}

class Refusal extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const text = (a: Any) => (Array.isArray(a) ? a.map((t) => t?.plain_text ?? "").join("") : "");
const bare = (id: unknown) => String(id ?? "").replaceAll("-", "").toLowerCase();

export function toCard(page: Any): Post {
  const p = page.properties ?? {};
  const num = (k: string) => (typeof p[k]?.number === "number" ? p[k].number : null);
  return {
    id: page.id, url: page.url,
    title: text(p["Title"]?.title) || "Untitled",
    status: p["Status"]?.status?.name ?? "Idea",
    platform: p["Platform"]?.select?.name ?? "",
    format: p["Format"]?.select?.name ?? "",
    pillar: p["Pillar"]?.select?.name ?? "",
    date: p["Publish Date"]?.date?.start ?? null,
    copy: text(p["Copy"]?.rich_text),
    asset_link: p["Asset link"]?.url ?? null,
    tracking_link: p["Tracking link"]?.url ?? null,
    post_link: p["Post link"]?.url ?? null,
    needs_sikhi_review: p["Needs Sikhi review"]?.checkbox === true,
    collab: text(p["Collab accounts"]?.rich_text),
    notes: text(p["Notes / Lesson"]?.rich_text),
    drafted_by: p["Drafted by"]?.select?.name ?? "",
    tier: p["Performance Tier"]?.select?.name ?? "",
    reach: num("Reach"), shares: num("Shares"), saves: num("Saves"), clicks: num("Link clicks"), signups: num("Signups"),
  };
}

/** Notion takes 2,000 characters per text object. Never cuts an emoji in half. */
export function richText(s: string): Any[] {
  const out: Any[] = [];
  for (let i = 0; i < s.length;) {
    let end = Math.min(i + 1900, s.length);
    const c = s.charCodeAt(end - 1);
    if (end < s.length && c >= 0xd800 && c <= 0xdbff) end--;
    out.push({ type: "text", text: { content: s.slice(i, end) } });
    i = end;
  }
  return out;
}

function httpUrl(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let u: URL | null = null;
  try {
    u = new URL(s);
  } catch { /* handled below */ }
  if (!u || !["https:", "http:"].includes(u.protocol) || s.length > 2000) {
    throw new Refusal(400, "The post link must be a full web address, like https://www.instagram.com/p/...");
  }
  return u.href;
}

export function cleanResults(v: unknown): Partial<Record<ResultKey, number | null>> {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Partial<Record<ResultKey, number | null>> = {};
  for (const k of Object.keys(RESULT_FIELDS) as ResultKey[]) {
    if (!(k in src)) continue;
    const raw = src[k];
    if (raw === null || raw === "") {
      out[k] = null;
      continue;
    }
    const n = typeof raw === "number" ? raw : Number(String(raw).replaceAll(",", ""));
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) throw new Refusal(400, `${RESULT_FIELDS[k]} must be a whole number, 0 or more`);
    out[k] = n;
  }
  if (!Object.keys(out).length) throw new Refusal(400, "Enter at least one number");
  return out;
}

interface Viewer { id: string; name: string; director: boolean; reviewer: boolean }

async function viewerFor(req: Request, db: Any): Promise<Viewer> {
  const token = /^Bearer\s+(\S+)$/i.exec((req.headers.get("authorization") ?? "").trim())?.[1];
  if (!token) throw new Refusal(401, "Sign in first");
  const { data: auth, error } = await db.auth.getUser(token);
  if (error || !auth?.user?.id) throw new Refusal(401, "Your sign-in has expired. Sign in again.");
  const id = auth.user.id as string;
  const [prof, rev] = await Promise.all([
    db.from("profiles").select("full_name, role, org_id").eq("id", id).maybeSingle(),
    db.from("approval_reviewers").select("role").eq("org_id", USM_ORG).eq("profile_id", id).eq("role", "sikhi").maybeSingle(),
  ]);
  if (prof.error || rev.error) throw new Error("profile lookup: " + (prof.error ?? rev.error).message);
  const inUsm = prof.data?.org_id === USM_ORG; // The calendar is USM's.
  const director = inUsm && ["director", "usm_admin"].includes(prof.data.role);
  const reviewer = inUsm && !!rev.data;
  if (!director && !reviewer) throw new Refusal(403, "Only directors and Sikhi reviewers can open the drafts");
  return { id, name: prof.data.full_name || auth.user.email || "A director", director, reviewer };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

async function list(b: Any, me: Viewer, deps: PostsDeps) {
  const and: Any[] = [];
  if (typeof b.platform === "string" && b.platform) and.push({ property: "Platform", select: { equals: b.platform.slice(0, 40) } });
  if (b.sikhi === true || !me.director) and.push({ property: "Needs Sikhi review", checkbox: { equals: true } });
  if (Array.isArray(b.status) && b.status.length) {
    const wanted = b.status.filter((s: unknown) => STATUSES.includes(String(s)));
    if (!wanted.length) throw new Refusal(400, "Unknown status");
    and.push({ or: wanted.map((s: string) => ({ property: "Status", status: { equals: s } })) });
  }
  // A date range keeps undated rows too, so an idea without a date never disappears.
  const range: Any[] = [];
  // One day wider on each side: a publish time near midnight can be another day for Notion than it is
  // in Pacific time. The portal then filters on the exact Pacific day.
  const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
  const isDay = (d: unknown): d is string => typeof d === "string" && YMD.test(d) && !Number.isNaN(Date.parse(d));
  if (isDay(b.from)) range.push({ property: "Publish Date", date: { on_or_after: shift(b.from, -1) } });
  if (isDay(b.to)) range.push({ property: "Publish Date", date: { on_or_before: shift(b.to, 1) } });
  // Notion nests filters two levels deep, so each bound carries its own "or no date".
  for (const r of range) and.push({ or: [r, { property: "Publish Date", date: { is_empty: true } }] });

  const rows: Any[] = [];
  let cursor: string | undefined;
  do {
    const q = await deps.notion("POST", `/data_sources/${CALENDAR_DS}/query`, {
      page_size: 100,
      ...(and.length ? { filter: { and } } : {}),
      sorts: [{ property: "Publish Date", direction: "ascending" }],
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    rows.push(...(q.results ?? []));
    cursor = q.has_more ? q.next_cursor : undefined;
  } while (cursor && rows.length < MAX_ROWS);

  const { count } = await deps.db.from("approval_reviewers").select("profile_id", { count: "exact", head: true }).eq("org_id", USM_ORG).eq("role", "sikhi");
  return {
    posts: rows.map(toCard),
    truncated: !!cursor,
    fetched_at: new Date().toISOString(),
    viewer: { name: me.name, director: me.director, sikhi_reviewer: me.reviewer },
    sikhi_reviewers: count ?? 0,
  };
}

async function loadPage(id: string, deps: PostsDeps): Promise<Any> {
  const page = await deps.notion("GET", `/pages/${id}`);
  // Only rows of the Content Calendar: this route must not reach any other page in the workspace.
  if (bare(page.parent?.data_source_id) !== bare(CALENDAR_DS) || page.in_trash || page.archived) throw new Refusal(404, "That post is not in the Content Calendar");
  return page;
}

/** How the change reads after the person's name. */
const WORDS: Record<string, string> = {
  approve: "approved",
  request_changes: "asked for changes to",
  edit_copy: "edited the copy of",
  schedule: "marked as scheduled:",
  posted: "marked as posted:",
  set_link: "changed the post link of",
  results: "logged results for",
  drop: "dropped",
  restore: "moved back to Draft:",
  flag_sikhi: "sent for Sikhi review:",
};

const CHANGES = "content_post_changes";
/** Longer than an edge function can run, so an open row this old belongs to one that died. */
const LOCK_MS = 7 * 60_000;

async function claim(action: string, id: string, me: Viewer, db: Any): Promise<string> {
  await db.from(CHANGES).update({ state: "unconfirmed", error: "never finished", finished_at: new Date().toISOString() })
    .eq("post_id", id).eq("state", "started").lt("created_at", new Date(Date.now() - LOCK_MS).toISOString());
  const { data, error } = await db.from(CHANGES).insert({ org_id: USM_ORG, post_id: id, actor_id: me.id, action }).select("id").single();
  if (error?.code === "23505") throw new Refusal(409, "Another change to this post is still being saved. Wait a moment, then refresh.");
  if (error || !data) {
    console.error("change log insert failed:", error?.message);
    throw new Refusal(503, NOT_LOGGED);
  }
  return data.id as string;
}
const NOT_LOGGED = "The change could not be logged, so nothing was saved. Try again.";

async function finish(change: string, state: "done" | "failed" | "unconfirmed", error: string | null, db: Any): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const r = await db.rpc("finish_content_post_change", { p_id: change, p_state: state, p_error: error });
    if (!r.error) return true;
    console.error("change log finish failed:", r.error.message);
    await new Promise((ok) => setTimeout(ok, 200 * (i + 1)));
  }
  return false;
}

/** The website's own word list (migration 021), so posts and pages follow one rule. */
async function hasSikhiTerms(copy: string, db: Any): Promise<boolean> {
  const { data, error } = await db.rpc("needs_sikhi_review", { p_text: copy });
  if (error) throw new Error("needs_sikhi_review: " + error.message);
  return data === true;
}

interface Plan { action: string; props: Record<string, Any>; to: string; copy: string; note: string; gated: boolean; sikhiOk: boolean; flagged: boolean; sentBack: boolean }

/** Checks every rule against the post as it is in Notion now. Throws a Refusal, or says what to write. */
async function plan(action: string, b: Any, before: Post, me: Viewer, db: Any): Promise<Plan> {
  if (!me.director && !(REVIEWER_ACTIONS.includes(action) && before.needs_sikhi_review)) {
    throw new Refusal(403, "Sikhi reviewers can approve or request changes on posts that need Sikhi review");
  }
  if (!FROM[action].includes(before.status)) {
    throw new Refusal(409, `This post is ${before.status} in Notion now, so that is not possible. Refresh to see the latest.`);
  }
  const usesCopy = ["approve", "edit_copy", "schedule", "posted"].includes(action);
  // Act only on the copy the person was looking at.
  if (usesCopy && b.base_copy !== before.copy) {
    throw new Refusal(409, "The copy changed in Notion since you opened this page. Refresh, then try again.");
  }

  const p: Plan = {
    action, props: {}, to: before.status, copy: before.copy, note: "", gated: before.needs_sikhi_review,
    sikhiOk: false, flagged: false, sentBack: false,
  };
  const status = (name: string) => {
    p.props["Status"] = { status: { name } };
    p.to = name;
  };
  if (action === "edit_copy") {
    p.copy = String(b.copy ?? "").replaceAll("\r\n", "\n").trim();
    if (!p.copy) throw new Refusal(400, "The copy cannot be empty");
    if (p.copy.length > MAX_COPY) throw new Refusal(400, "Keep the copy under 20,000 characters");
    p.props["Copy"] = { rich_text: richText(p.copy) };
  }
  if (action === "approve" && !p.copy.trim()) throw new Refusal(400, "Add the copy before approving");
  if (usesCopy && !p.gated && await hasSikhiTerms(p.copy, db)) {
    p.gated = p.flagged = true;
    p.props["Needs Sikhi review"] = { checkbox: true };
    // Only a reviewer's own approval or edit goes through. Anything else just raises the flag.
    if (action !== "edit_copy" && !(action === "approve" && me.reviewer)) {
      p.action = "flag_sikhi";
      if (before.status !== "Draft") status("Draft");
      return p;
    }
  }

  switch (action) {
    case "approve":
      if (p.gated && !me.reviewer) throw new Refusal(403, "This post needs Sikhi review. Only a named Sikhi reviewer can approve it.");
      p.sikhiOk = me.reviewer;
      status("Approved");
      break;
    case "request_changes":
      p.note = String(b.note ?? "").trim().slice(0, MAX_NOTE);
      if (!p.note) throw new Refusal(400, "Say what should change");
      status("Draft");
      p.props["Notes / Lesson"] = {
        rich_text: richText([before.notes, `[${new Date().toISOString().slice(0, 10)}] ${me.name} asked for changes: ${p.note}`].filter(Boolean).join("\n").slice(-MAX_COPY)),
      };
      break;
    case "edit_copy":
      p.sikhiOk = me.reviewer;
      if (p.gated && !me.reviewer && ["Approved", "Scheduled"].includes(before.status)) {
        status("Draft");
        p.sentBack = true;
      }
      break;
    case "schedule":
    case "posted":
      if (p.gated) {
        const { data, error } = await db.from(CHANGES).select("copy_after").eq("post_id", before.id).eq("state", "done").eq("sikhi_ok", true)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw new Error("approved copy lookup: " + error.message);
        if (data?.copy_after !== before.copy) {
          throw new Refusal(409, "This copy is not the version a Sikhi reviewer approved here. Use Request changes to send it back for review.");
        }
      }
      status(action === "schedule" ? "Scheduled" : "Posted");
      if (action === "posted") {
        const link = httpUrl(b.link);
        if (link) p.props["Post link"] = { url: link };
      }
      break;
    case "set_link": p.props["Post link"] = { url: httpUrl(b.link) }; break;
    case "results":
      for (const [k, v] of Object.entries(cleanResults(b.results))) p.props[RESULT_FIELDS[k as ResultKey]] = { number: v };
      break;
    case "drop": status("Dropped"); break;
    case "restore": status("Draft"); break;
  }
  return p;
}

/**
 * Undoes a status that should not have stuck. Draft, or Idea if it was one: never Approved or
 * Scheduled, because the copy or the review flag is no longer what was approved. Tries three times.
 */
async function backToSafety(id: string, was: string, notion: PostsDeps["notion"]): Promise<Post> {
  const body = { properties: { Status: { status: { name: was === "Idea" ? "Idea" : "Draft" } } } };
  for (let i = 1;; i++) {
    try {
      return toCard(await notion("PATCH", `/pages/${id}`, body));
    } catch (e) {
      if (i === 3) throw new Error("status could not be put back: " + (e as Error).message);
      await new Promise((ok) => setTimeout(ok, 300 * i));
    }
  }
}

async function change(action: string, b: Any, me: Viewer, deps: PostsDeps) {
  const { db, notion } = deps;
  if (!/^[0-9a-f]{32}$/.test(bare(b.id))) throw new Refusal(400, "Unknown post");
  const id = bare(b.id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const row = await claim(action, id, me, db);

  let before: Post, p: Plan;
  try {
    before = toCard(await loadPage(id, deps));
    p = await plan(action, b, before, me, db);
    const { error } = await db.from(CHANGES).update({
      action: p.action, summary: `${WORDS[p.action]} "${before.title.slice(0, 300)}"${p.sentBack ? " (back to Draft for Sikhi review)" : ""}`,
      title: before.title.slice(0, 300), platform: before.platform, url: before.url, drafted_by: before.drafted_by,
      from_status: before.status, to_status: p.to, gated: p.gated, sikhi_ok: p.sikhiOk,
      copy_before: before.copy, copy_after: p.copy, note: p.note || null,
    }).eq("id", row);
    if (error) {
      console.error("change log update failed:", error.message);
      throw new Refusal(503, NOT_LOGGED);
    }
  } catch (e) {
    // Notion was not touched, so there is nothing to record. A row left behind expires after LOCK_MS.
    await db.from(CHANGES).delete().eq("id", row);
    throw e;
  }

  let post: Post;
  try {
    post = toCard(await notion("PATCH", `/pages/${id}`, { properties: p.props }));
    // Someone can still type or tick "Needs Sikhi review" in Notion between our read and our write.
    // Notion's answer shows the row as it is now, so check again what the decision rested on.
    const copyMoved = post.copy !== p.copy;
    const newlyGated = post.needs_sikhi_review && !p.gated;
    if (["approve", "schedule", "posted"].includes(p.action) && (copyMoved || newlyGated)) {
      await backToSafety(id, before.status, notion);
      await finish(row, "failed", `${copyMoved ? "copy" : "Sikhi review flag"} changed in Notion while saving`, db);
      throw new Refusal(409, copyMoved
        ? "The copy changed in Notion while this was being saved, so the post is back in Draft. Refresh and look at the new copy."
        : "This post was marked for Sikhi review while this was being saved, so it is back in Draft. Refresh to see it.");
    }
    if (p.action === "edit_copy" && !me.reviewer && newlyGated && ["Approved", "Scheduled"].includes(post.status)) {
      post = await backToSafety(id, "Draft", notion);
      p.sentBack = true;
      const { error } = await db.from(CHANGES).update({ to_status: "Draft", gated: true }).eq("id", row);
      if (error) console.error("change log update failed:", error.message);
    }
  } catch (e) {
    // A 4xx means Notion refused it. Anything else may or may not have been saved.
    if (!(e instanceof Refusal)) await finish(row, /^notion 4/.test((e as Error).message) ? "failed" : "unconfirmed", (e as Error).message, db);
    throw e;
  }
  return { post, logged: await finish(row, "done", null, db), sent_back: p.sentBack, flagged: p.flagged };
}

export async function handlePosts(req: Request, raw: string, deps: PostsDeps): Promise<Response> {
  try {
    if (req.method !== "POST") throw new Refusal(405, "POST only");
    const me = await viewerFor(req, deps.db);
    let b: Any;
    try {
      b = JSON.parse(raw);
    } catch {
      throw new Refusal(400, "Invalid JSON");
    }
    const action = String(b?.action ?? "");
    if (action === "list") return json(await list(b, me, deps));
    if (!Object.hasOwn(FROM, action)) throw new Refusal(400, "Unknown action");
    return json(await change(action, b, me, deps));
  } catch (e) {
    if (e instanceof Refusal) return json({ error: e.message }, e.status);
    console.error("usm-marketing/posts:", (e as Error).message);
    return json({ error: "Notion did not answer. Nothing was confirmed as saved; refresh before trying again." }, 502);
  }
}
