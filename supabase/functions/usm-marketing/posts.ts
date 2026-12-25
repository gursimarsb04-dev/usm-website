// Portal route: POST /functions/v1/usm-marketing/posts
// Authorization: Bearer <the signed-in person's Supabase access token>
//
// Lets /portal/drafts read and change the Notion Content Calendar without NOTION_API_KEY leaving
// Supabase. The token is checked with the Supabase auth API, then the profile decides:
//   director                 every action, except approving a post that needs Sikhi review
//   Sikhi reviewer           list, approve and request changes on posts that need Sikhi review
//   anyone else              403
// A post that needs Sikhi review can only reach Approved through someone in approval_reviewers, and
// editing its copy afterwards sends it back to Draft unless the editor is a reviewer.
//
// Every change writes an `activity` row with the person's name; approve and request changes also
// write a decided `approvals` row (kind content_post, migration 032).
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
  if (YMD.test(b.from ?? "")) range.push({ property: "Publish Date", date: { on_or_after: b.from } });
  if (YMD.test(b.to ?? "")) range.push({ property: "Publish Date", date: { on_or_before: b.to } });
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

async function loadPage(id: unknown, deps: PostsDeps): Promise<Any> {
  if (!/^[0-9a-f]{32}$/.test(bare(id))) throw new Refusal(400, "Unknown post");
  const page = await deps.notion("GET", `/pages/${id}`);
  // Only rows of the Content Calendar: this route must not reach any other page in the workspace.
  if (bare(page.parent?.data_source_id) !== bare(CALENDAR_DS) || page.in_trash || page.archived) throw new Refusal(404, "That post is not in the Content Calendar");
  return page;
}

const VERB: Record<string, [verb: string, words: string]> = {
  approve: ["approved", "approved"],
  request_changes: ["changes_requested", "asked for changes to"],
  edit_copy: ["edited", "edited the copy of"],
  schedule: ["scheduled", "marked as scheduled:"],
  posted: ["posted", "marked as posted:"],
  set_link: ["link_set", "changed the post link of"],
  results: ["results_logged", "logged results for"],
  drop: ["dropped", "dropped"],
  restore: ["restored", "moved back to Draft:"],
};

async function change(action: string, b: Any, me: Viewer, deps: PostsDeps) {
  const before = toCard(await loadPage(b.id, deps));
  if (!me.director && !(REVIEWER_ACTIONS.includes(action) && before.needs_sikhi_review)) {
    throw new Refusal(403, "Sikhi reviewers can approve or request changes on posts that need Sikhi review");
  }
  if (!FROM[action].includes(before.status)) {
    throw new Refusal(409, `This post is ${before.status} in Notion now, so that is not possible. Refresh to see the latest.`);
  }
  // Approve or edit only what the person was looking at.
  if ((action === "approve" || action === "edit_copy") && b.base_copy !== before.copy) {
    throw new Refusal(409, "The copy changed in Notion since you opened this page. Refresh, then try again.");
  }

  const props: Record<string, Any> = {};
  const status = (name: string) => (props["Status"] = { status: { name } });
  const note = String(b.note ?? "").trim().slice(0, MAX_NOTE);
  let sentBack = false;

  switch (action) {
    case "approve":
      if (before.needs_sikhi_review && !me.reviewer) throw new Refusal(403, "This post needs Sikhi review. Only a named Sikhi reviewer can approve it.");
      if (!before.copy.trim()) throw new Refusal(400, "Add the copy before approving");
      status("Approved");
      break;
    case "request_changes": {
      if (!note) throw new Refusal(400, "Say what should change");
      const line = `[${new Date().toISOString().slice(0, 10)}] ${me.name} asked for changes: ${note}`;
      status("Draft");
      props["Notes / Lesson"] = { rich_text: richText([before.notes, line].filter(Boolean).join("\n").slice(-MAX_COPY)) };
      break;
    }
    case "edit_copy": {
      const copy = String(b.copy ?? "").replaceAll("\r\n", "\n").trim();
      if (!copy) throw new Refusal(400, "The copy cannot be empty");
      if (copy.length > MAX_COPY) throw new Refusal(400, "Keep the copy under 20,000 characters");
      props["Copy"] = { rich_text: richText(copy) };
      let gated = before.needs_sikhi_review;
      if (!gated) {
        // The same word list the website approvals use (migration 021).
        const { data, error } = await deps.db.rpc("needs_sikhi_review", { p_text: copy });
        if (error) throw new Error("needs_sikhi_review: " + error.message);
        if (data === true) {
          gated = true;
          props["Needs Sikhi review"] = { checkbox: true };
        }
      }
      if (gated && !me.reviewer && ["Approved", "Scheduled"].includes(before.status)) {
        status("Draft");
        sentBack = true;
      }
      break;
    }
    case "schedule": status("Scheduled"); break;
    case "posted": {
      status("Posted");
      const link = httpUrl(b.link);
      if (link) props["Post link"] = { url: link };
      break;
    }
    case "set_link": props["Post link"] = { url: httpUrl(b.link) }; break;
    case "results":
      for (const [k, v] of Object.entries(cleanResults(b.results))) props[RESULT_FIELDS[k as ResultKey]] = { number: v };
      break;
    case "drop": status("Dropped"); break;
    case "restore": status("Draft"); break;
  }

  const post = toCard(await deps.notion("PATCH", `/pages/${before.id}`, { properties: props }));
  const logged = await log(action, before, post, note, sentBack, me, deps.db).catch((e) => {
    console.error("content post log failed:", (e as Error).message);
    return false;
  });
  return { post, logged, sent_back: sentBack };
}

/** Notion already changed by now, so a log failure is reported, not raised. */
async function log(action: string, before: Post, after: Post, note: string, sentBack: boolean, me: Viewer, db: Any): Promise<boolean> {
  const [verb, words] = VERB[action];
  const base = { title: after.title.slice(0, 300), platform: after.platform, publish_date: after.date, url: after.url };
  const activity = await db.from("activity").insert({
    org_id: USM_ORG, subject_type: "content_post", subject_id: after.id, verb, actor_id: me.id,
    summary: `${me.name} ${words} "${after.title.slice(0, 300)}"${note ? `: ${note}` : ""}${sentBack ? " (back to Draft for Sikhi review)" : ""}`,
    payload: {
      ...base, from: before.status, to: after.status, ...(note ? { note } : {}),
      ...(action === "edit_copy" ? { copy_before: before.copy, copy_after: after.copy } : {}),
      ...(action === "results" ? { results: { reach: after.reach, shares: after.shares, saves: after.saves, clicks: after.clicks, signups: after.signups } } : {}),
    },
  });
  if (activity.error) throw new Error(activity.error.message);
  if (action !== "approve" && action !== "request_changes") return true;
  const now = new Date().toISOString();
  const signed = action === "approve" && before.needs_sikhi_review;
  const approval = await db.from("approvals").insert({
    org_id: USM_ORG, kind: "content_post",
    target_ref: { table: "notion_content_calendar", id: after.id },
    payload: { ...base, summary: [after.platform, after.title].filter(Boolean).join(": ").slice(0, 300), decided_by_name: me.name, ...(note ? { note } : {}) },
    diff: { after: before.copy },
    requested_by: before.drafted_by || "Content Calendar",
    reviewer_role: before.needs_sikhi_review ? "sikhi" : "director",
    sikhi_signed_off_by: signed ? me.id : null,
    sikhi_signed_off_at: signed ? now : null,
    status: action === "approve" ? "applied" : "rejected",
    decided_by: me.id, decided_at: now,
  });
  if (approval.error) throw new Error(approval.error.message);
  return true;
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
