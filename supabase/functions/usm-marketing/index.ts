// usm-marketing: the #marketing agents for United Sikh Movement.
//
// Three entry points:
//  1. pg_cron via public.invoke_automation() (migration 029), header x-cron-secret, ?job=
//       weekly_pulse      Mondays: last week's results, Performance Tier update, what needs approval
//       daily_queue       Weekdays: posts due today/tomorrow that aren't approved or scheduled yet
//       newsletter_draft  First Monday of the month: drafts USM Pulse into the Content Calendar
//       health            Checks Notion, Slack and Anthropic access (no posting)
//  2. Slack slash command /draft <brief> (signed with SLACK_SIGNING_SECRET): Content Studio drafts a
//     package of posts into the Notion Content Calendar as Draft rows and replies in the channel.
//  3. The portal, POST /usm-marketing/posts with the signed-in person's access token: /portal/drafts
//     lists and updates Content Calendar rows (see posts.ts).
//
// Rules: AI only ever creates Draft rows. Nothing posts to Instagram/LinkedIn/Mailchimp. Never touches
// Google Drive. Never invents numbers: the model must use [brackets] for anything not in its context.
import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import { handlePosts } from "./posts.ts";

const NOTION_VERSION = "2025-09-03";
const CALENDAR_DS = "43bba3cd-3947-816d-9f21-000b2b9dac06";
const EVENTS_DS = "438ba3cd-3947-8162-8683-000b06c10e81";
const HOOKS_DS = "438ba3cd-3947-81ac-b2ac-000b9ca1c6b0";
const STRATEGY_PAGE = "438ba3cd3947817c8ed5ce52b402891b";
const CALENDAR_URL = "https://app.notion.com/p/43bba3cd39478187afe7db313703f3cc";
const PLATFORMS = ["Instagram", "LinkedIn", "Blog", "Email", "YouTube", "TikTok"];
const FORMATS = ["Reel", "Carousel", "Story", "Static post", "Video", "Article", "Newsletter"];
const PILLARS = ["Event journey", "Sikh excellence and careers", "Sangat and SSA life", "Sikhi and identity", "Resources and impact"];
const YEARS = ["2024", "2025", "2025-26", "2026", "2026-27", "2027"];

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const MODEL = env("MARKETING_MODEL") || "claude-sonnet-5-5";
const FALLBACK_MODEL = "claude-haiku-4-5";

// ---------- small helpers ----------
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const redact = (s: string) =>
  s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, "[phone]");
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
function ptToday(): Date {
  const s = new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
  const d = new Date(s);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

// ---------- Notion ----------
// deno-lint-ignore no-explicit-any
async function notion(method: string, path: string, body?: unknown, attempt = 0): Promise<any> {
  const res = await fetch("https://api.notion.com/v1" + path, {
    method,
    headers: { Authorization: "Bearer " + env("NOTION_API_KEY"), "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429 && attempt < 3) {
    await new Promise((r) => setTimeout(r, 1500));
    return notion(method, path, body, attempt + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`notion ${res.status} ${data?.code ?? ""}: ${data?.message ?? ""}`);
  return data;
}
// deno-lint-ignore no-explicit-any
const rt = (a: any) => (Array.isArray(a) ? a.map((t) => t?.plain_text ?? "").join("") : "");
// deno-lint-ignore no-explicit-any
function pv(p: any): string {
  if (!p) return "";
  switch (p.type) {
    case "title": return rt(p.title);
    case "rich_text": return rt(p.rich_text);
    case "select": return p.select?.name ?? "";
    case "status": return p.status?.name ?? "";
    // deno-lint-ignore no-explicit-any
    case "multi_select": return (p.multi_select ?? []).map((o: any) => o.name).join(", ");
    case "date": return p.date?.start ?? "";
    case "number": return p.number == null ? "" : String(p.number);
    case "checkbox": return p.checkbox ? "Yes" : "";
    case "url": return p.url ?? "";
    default: return "";
  }
}
// deno-lint-ignore no-explicit-any
async function queryAll(ds: string, body: Record<string, unknown>, limit = 200): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const out: any[] = [];
  let cursor: string | undefined;
  do {
    const q = await notion("POST", `/data_sources/${ds}/query`, { page_size: 100, ...body, ...(cursor ? { start_cursor: cursor } : {}) });
    out.push(...(q.results ?? []));
    cursor = q.has_more && out.length < limit ? q.next_cursor : undefined;
  } while (cursor);
  return out;
}
const textChunks = (s: string) => {
  const out = [];
  for (let i = 0; i < s.length && out.length < 50; i += 1900) out.push({ type: "text", text: { content: s.slice(i, i + 1900) } });
  return out;
};

type Post = {
  title: string; status: string; platform: string; format: string; date: string; url: string;
  reach: number | null; shares: number | null; saves: number | null; clicks: number | null; signups: number | null; tier: string; id: string;
};
// deno-lint-ignore no-explicit-any
function toPost(p: any): Post {
  const pr = p.properties ?? {};
  const num = (k: string) => (pr[k]?.number ?? null) as number | null;
  return {
    id: p.id, url: p.url, title: pv(pr["Title"]) || "Untitled", status: pv(pr["Status"]), platform: pv(pr["Platform"]),
    format: pv(pr["Format"]), date: pv(pr["Publish Date"]), reach: num("Reach"), shares: num("Shares"), saves: num("Saves"),
    clicks: num("Link clicks"), signups: num("Signups"), tier: pv(pr["Performance Tier"]),
  };
}
async function calendarBetween(from: string, to: string): Promise<Post[]> {
  const rows = await queryAll(CALENDAR_DS, {
    filter: { and: [{ property: "Publish Date", date: { on_or_after: from } }, { property: "Publish Date", date: { on_or_before: to } }] },
    sorts: [{ property: "Publish Date", direction: "ascending" }],
  });
  return rows.map(toPost);
}

// ---------- Slack ----------
// deno-lint-ignore no-explicit-any
async function slack(method: string, body: Record<string, unknown>): Promise<any> {
  const res = await fetch("https://slack.com/api/" + method, {
    method: "POST",
    headers: { Authorization: "Bearer " + env("SLACK_BOT_TOKEN"), "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  return res.json();
}
async function marketingChannel(): Promise<{ id: string | null; note: string }> {
  if (env("SLACK_MARKETING_CHANNEL_ID")) return { id: env("SLACK_MARKETING_CHANNEL_ID"), note: "env" };
  const { data } = await db.from("automation_state").select("value").eq("key", "marketing_channel").maybeSingle();
  if (data?.value?.id) return { id: data.value.id as string, note: "cached" };
  let cursor = "";
  for (let i = 0; i < 10; i++) {
    const r = await fetch("https://slack.com/api/conversations.list?limit=500&exclude_archived=true&types=public_channel,private_channel" + (cursor ? "&cursor=" + cursor : ""), {
      headers: { Authorization: "Bearer " + env("SLACK_BOT_TOKEN") },
    }).then((x) => x.json());
    if (!r.ok) return { id: null, note: "conversations.list failed: " + r.error };
    // deno-lint-ignore no-explicit-any
    const ch = (r.channels ?? []).find((c: any) => c.name === "marketing");
    if (ch) {
      await db.from("automation_state").upsert({ key: "marketing_channel", value: { id: ch.id, is_member: ch.is_member } });
      return { id: ch.id, note: ch.is_member ? "found" : "found, bot not a member" };
    }
    cursor = r.response_metadata?.next_cursor ?? "";
    if (!cursor) break;
  }
  return { id: null, note: "no #marketing channel found" };
}
async function postToMarketing(text: string): Promise<{ ok: boolean; error?: string }> {
  const ch = await marketingChannel();
  if (!ch.id) return { ok: false, error: ch.note };
  let r = await slack("chat.postMessage", { channel: ch.id, text, unfurl_links: false, mrkdwn: true });
  if (!r.ok && r.error === "not_in_channel") {
    await slack("conversations.join", { channel: ch.id });
    r = await slack("chat.postMessage", { channel: ch.id, text, unfurl_links: false, mrkdwn: true });
  }
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}
async function verifySlack(req: Request, raw: string): Promise<boolean> {
  const ts = req.headers.get("x-slack-request-timestamp") ?? "";
  const sig = req.headers.get("x-slack-signature") ?? "";
  if (!ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("SLACK_SIGNING_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v0:${ts}:${raw}`));
  const hex = "v0=" + Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(hex, sig);
}

// ---------- Anthropic ----------
// deno-lint-ignore no-explicit-any
async function claudeTool(system: string, user: string, tool: { name: string; description: string; input_schema: unknown }, maxTokens = 8000): Promise<any> {
  for (const model of [MODEL, FALLBACK_MODEL]) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, tools: [tool], tool_choice: { type: "tool", name: tool.name }, messages: [{ role: "user", content: user }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      // deno-lint-ignore no-explicit-any
      const use = (data.content ?? []).find((c: any) => c.type === "tool_use");
      if (use) return { input: use.input, model, usage: data.usage };
    }
    if (model === FALLBACK_MODEL) throw new Error(`anthropic ${res.status}: ${data?.error?.message ?? "no tool output"}`);
  }
}

// ---------- context for drafting ----------
async function strategyText(): Promise<string> {
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const d = await notion("GET", `/blocks/${STRATEGY_PAGE}/children?page_size=100${cursor ? "&start_cursor=" + cursor : ""}`);
    for (const b of d.results ?? []) {
      const t = rt(b[b.type]?.rich_text) || (b.type === "table_row" ? (b.table_row.cells ?? []).map(rt).join(" | ") : "");
      if (t) out.push(t);
      if (b.type === "table" && b.has_children) {
        const rows = await notion("GET", `/blocks/${b.id}/children?page_size=100`);
        // deno-lint-ignore no-explicit-any
        for (const r of rows.results ?? []) out.push((r.table_row?.cells ?? []).map((c: any) => rt(c)).join(" | "));
      }
    }
    cursor = d.has_more ? d.next_cursor : undefined;
  } while (cursor && out.join("\n").length < 20000);
  return out.join("\n").slice(0, 20000);
}
async function hooks(): Promise<string> {
  const rows = await queryAll(HOOKS_DS, {}, 80);
  return rows
    // deno-lint-ignore no-explicit-any
    .map((r: any) => Object.values(r.properties ?? {}).map(pv).filter(Boolean).join(" | "))
    .slice(0, 80)
    .join("\n");
}
async function upcomingEvents(): Promise<{ text: string; byTitle: Record<string, string> }> {
  const rows = await queryAll(EVENTS_DS, {}, 100);
  const today = isoDay(ptToday());
  const byTitle: Record<string, string> = {};
  const lines: string[] = [];
  for (const r of rows) {
    const pr = r.properties ?? {};
    // deno-lint-ignore no-explicit-any
    const title = pv(Object.values(pr).find((p: any) => p?.type === "title"));
    const vals = Object.entries(pr).map(([k, p]) => [k, pv(p)]).filter(([, v]) => v);
    // deno-lint-ignore no-explicit-any
    const dateVal = (Object.values(pr).find((p: any) => p?.type === "date") as any)?.date?.start ?? "";
    if (pv(pr["Currency"]) === "Outdated" || (dateVal && dateVal < today)) continue;
    byTitle[title.toLowerCase()] = r.id;
    lines.push(vals.map(([k, v]) => `${k}: ${v}`).join("; "));
  }
  return { text: lines.slice(0, 25).join("\n"), byTitle };
}
async function brainFacts(brief: string): Promise<string> {
  const q = brief.replace(/[^\w\s]/g, " ").split(/\s+/).filter((w) => w.length > 3).slice(0, 8).join(" or ");
  if (!q) return "";
  const { data } = await db
    .from("second_brain_chunks")
    .select("content, second_brain_sources!inner(title, notion_database, currency, trust_level)")
    .textSearch("fts", q, { type: "websearch" })
    .eq("second_brain_sources.currency", "Current")
    .neq("second_brain_sources.trust_level", "braindump")
    .limit(14);
  // deno-lint-ignore no-explicit-any
  return (data ?? []).map((c: any) => `[${c.second_brain_sources?.notion_database}: ${c.second_brain_sources?.title}]\n${c.content}`).join("\n\n").slice(0, 16000);
}

const STUDIO_SYSTEM = `You are Content Studio for United Sikh Movement (USM), a 501(c)(3) that supports campus Sikh Student Associations (SSAs). You draft marketing posts. A human (the marketing lead) approves and publishes everything. You never publish.

Rules you never break:
1. Zero invention. Every number, date, name, partner and quote must come from the CONTEXT below. If it is missing, write it in [brackets], e.g. [check-in count]. Venue capacity is not attendance. Put the source of each number in production_notes.
2. People: never name a student, mentor, sponsor or winner in public copy unless the context shows they agreed; use [Name] and add "get OK from [Name]" to production_notes.
3. Privacy: never include phone numbers, emails, addresses, birthdays or payment details.
4. Sikhi: anything quoting Gurbani or about Sikh history, theology or practice -> needs_sikhi_review = true. Never translate or paraphrase Gurbani; leave [Sikhi reviewer to confirm].
5. No promises of jobs, internships or outcomes. Say what past attendees reported, with the source.
6. SSAs are independent student organizations; USM is a resource and partner, never their boss.

Voice: warm and plain, one student talking to another, contractions, lead with people and feeling. No em dashes. No hype words. 1 or 2 mentors per carousel. Instagram captions under 125 words. LinkedIn 80 to 200 words, rewritten for alumni, mentors and sponsors (not a copy of the Instagram caption). Personal invite texts under 300 characters. Start hooks from the HOOK BANK when one fits.

A full package (only include what the brief needs): Instagram carousel (5-7 slides, one idea per slide), Reel script (2-second hook, shot list, on-screen text), Story frames with stickers, LinkedIn post, SSA share kit (graphic, paste-ready caption, link, post date), personal invite messages in 3 versions (SSA president, past attendee, friend). Put slide-by-slide or shot-by-shot detail in copy. Pick sensible publish dates on or after today, avoiding dates already taken in EXISTING CALENDAR.`;

const SAVE_DRAFTS = {
  name: "save_drafts",
  description: "Save the drafted posts as Draft rows in the USM Content Calendar.",
  input_schema: {
    type: "object",
    properties: {
      posts: {
        type: "array",
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            platform: { type: "string", enum: PLATFORMS },
            format: { type: "string", enum: FORMATS },
            pillar: { type: "string", enum: PILLARS },
            publish_date: { type: "string", description: "YYYY-MM-DD" },
            copy: { type: "string" },
            collab_accounts: { type: "string" },
            needs_sikhi_review: { type: "boolean" },
            event_title: { type: "string", description: "Exact event title from UPCOMING EVENTS, or empty" },
            production_notes: { type: "string", description: "Sources used, what needs someone's OK, what to film" },
          },
          required: ["title", "platform", "format", "pillar", "publish_date", "copy", "needs_sikhi_review", "production_notes"],
        },
      },
      needs_human: { type: "array", items: { type: "string" }, description: "Short list of OKs, numbers or filming a human must handle" },
    },
    required: ["posts", "needs_human"],
  },
};

// deno-lint-ignore no-explicit-any
async function createDraftRow(p: any, eventId: string | null) {
  const year = p.publish_date?.slice(0, 4);
  const props: Record<string, unknown> = {
    Title: { title: textChunks(String(p.title).slice(0, 200)) },
    Status: { status: { name: "Draft" } },
    Platform: { select: { name: PLATFORMS.includes(p.platform) ? p.platform : "Instagram" } },
    Format: { select: { name: FORMATS.includes(p.format) ? p.format : "Static post" } },
    Pillar: { select: { name: PILLARS.includes(p.pillar) ? p.pillar : "Event journey" } },
    Copy: { rich_text: textChunks(redact(String(p.copy ?? ""))) },
    "Collab accounts": { rich_text: textChunks(String(p.collab_accounts ?? "")) },
    "Needs Sikhi review": { checkbox: !!p.needs_sikhi_review },
    "Drafted by": { select: { name: "AI" } },
  };
  if (/^\d{4}-\d{2}-\d{2}$/.test(p.publish_date ?? "")) props["Publish Date"] = { date: { start: p.publish_date } };
  if (YEARS.includes(year)) props["Year"] = { select: { name: year } };
  if (eventId) props["Event"] = { relation: [{ id: eventId }] };
  const children = [
    { object: "block", type: "heading_2", heading_2: { rich_text: textChunks("Production notes") } },
    { object: "block", type: "paragraph", paragraph: { rich_text: textChunks(redact(String(p.production_notes ?? "")) || "None") } },
  ];
  const page = await notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: CALENDAR_DS }, properties: props, children });
  return page.url as string;
}

async function draftPackage(brief: string, who: string) {
  const today = ptToday();
  const [strategy, hookBank, events, existing, facts] = await Promise.all([
    strategyText().catch(() => ""),
    hooks().catch(() => ""),
    upcomingEvents().catch(() => ({ text: "", byTitle: {} as Record<string, string> })),
    calendarBetween(isoDay(today), isoDay(addDays(today, 45))).catch(() => [] as Post[]),
    brainFacts(brief).catch(() => ""),
  ]);
  const user = `TODAY: ${isoDay(today)} (Pacific)
BRIEF from ${who}: ${redact(brief)}

CONTEXT
== CONTENT STRATEGY ==
${strategy}
== HOOK BANK ==
${hookBank}
== UPCOMING EVENTS ==
${events.text}
== FACTS FROM THE SECOND BRAIN (Current, vetted) ==
${facts}
== EXISTING CALENDAR (next 45 days) ==
${existing.map((p) => `${p.date} ${p.platform} ${p.format}: ${p.title} [${p.status}]`).join("\n")}`;
  const out = await claudeTool(STUDIO_SYSTEM, user, SAVE_DRAFTS);
  const urls: { title: string; url: string; date: string; platform: string }[] = [];
  for (const p of (out.input?.posts ?? []).slice(0, 10)) {
    const evId = p.event_title ? events.byTitle[String(p.event_title).toLowerCase()] ?? null : null;
    urls.push({ title: p.title, url: await createDraftRow(p, evId), date: p.publish_date, platform: p.platform });
  }
  return { posts: urls, needs_human: (out.input?.needs_human ?? []) as string[], model: out.model, usage: out.usage };
}

// ---------- jobs ----------
const per1k = (p: Post) => (p.reach && p.reach > 0 ? (((p.shares ?? 0) + (p.saves ?? 0)) / p.reach) * 1000 : null);

async function weeklyPulse() {
  const today = ptToday();
  const lastWeekStart = isoDay(addDays(today, -7));
  const yesterday = isoDay(addDays(today, -1));
  const [recent, last30, upcoming] = await Promise.all([
    calendarBetween(lastWeekStart, yesterday),
    calendarBetween(isoDay(addDays(today, -37)), isoDay(addDays(today, -7))),
    calendarBetween(isoDay(today), isoDay(addDays(today, 6))),
  ]);

  // Performance Tier for posts 7-37 days old with results, by (shares+saves)/1k reach quartile.
  const scored = last30.filter((p) => p.status === "Posted" && per1k(p) !== null);
  let tiersUpdated = 0;
  if (scored.length >= 4) {
    const sorted = [...scored].sort((a, b) => (per1k(a)! - per1k(b)!));
    const q1 = per1k(sorted[Math.floor(sorted.length * 0.25)])!;
    const q3 = per1k(sorted[Math.floor(sorted.length * 0.75)])!;
    for (const p of scored) {
      const v = per1k(p)!;
      const tier = v >= q3 ? "Winner" : v <= q1 ? "Flop" : "Solid";
      if (tier !== p.tier) {
        await notion("PATCH", `/pages/${p.id}`, { properties: { "Performance Tier": { select: { name: tier } } } });
        tiersUpdated++;
      }
    }
  }

  const planned = recent.filter((p) => p.status !== "Dropped");
  const shipped = planned.filter((p) => p.status === "Posted");
  const top = [...last30, ...recent].filter((p) => per1k(p) !== null).sort((a, b) => per1k(b)! - per1k(a)!)[0];
  const signups = [...recent, ...last30].reduce((s, p) => s + (p.signups ?? 0), 0);
  const missing = last30.filter((p) => p.status === "Posted" && p.reach === null);
  const needApproval = upcoming.filter((p) => ["Idea", "Draft"].includes(p.status));

  // Site signups (Supabase) in the last 7 days, by source prefix.
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: subs } = await db.from("newsletter_subscribers").select("source").gte("created_at", since);
  const bySource: Record<string, number> = {};
  for (const s of subs ?? []) {
    const k = String(s.source ?? "unknown").split(":")[0];
    bySource[k] = (bySource[k] ?? 0) + 1;
  }
  const { count: regs } = await db.from("registrations").select("id", { count: "exact", head: true }).gte("created_at", since);

  const lines = [
    `*Marketing pulse, week of ${lastWeekStart}*`,
    `• Posts shipped: ${shipped.length} of ${planned.length} planned`,
    `• Site email signups (7 days): ${(subs ?? []).length}${Object.keys(bySource).length ? " (" + Object.entries(bySource).map(([k, v]) => `${k} ${v}`).join(", ") + ")" : ""} · event registrations: ${regs ?? 0}`,
    `• Signups logged on posts: ${signups || "not logged"}`,
    top ? `• Top post: <${top.url}|${top.title}> (${per1k(top)!.toFixed(1)} shares+saves per 1k reach)` : `• Top post: no results logged yet`,
    `• Posts missing results: ${missing.length}${missing.length ? ` (<${CALENDAR_URL}|log them in Needs results>)` : ""}`,
    needApproval.length
      ? `• Needs your approval this week (${needApproval.length}):\n${needApproval.slice(0, 8).map((p) => `   ◦ ${p.date} ${p.platform}: <${p.url}|${p.title}>`).join("\n")}`
      : `• Nothing waiting for approval this week`,
    tiersUpdated ? `• Updated Performance Tier on ${tiersUpdated} posts` : "",
  ].filter(Boolean);
  const posted = await postToMarketing(lines.join("\n"));
  return { shipped: shipped.length, planned: planned.length, signups7d: (subs ?? []).length, needApproval: needApproval.length, tiersUpdated, posted };
}

async function dailyQueue() {
  const today = ptToday();
  const rows = await calendarBetween(isoDay(today), isoDay(addDays(today, 1)));
  const todo = rows.filter((p) => ["Idea", "Draft", "Approved"].includes(p.status));
  if (!todo.length) return { skipped: "nothing due" };
  const lines = [
    `*Today and tomorrow*`,
    ...todo.map((p) => {
      const what = p.status === "Approved" ? "approved, not scheduled yet" : "needs your approval";
      return `• ${p.date === isoDay(today) ? "Today" : "Tomorrow"} · ${p.platform} ${p.format}: <${p.url}|${p.title}> (${what})`;
    }),
  ];
  return { count: todo.length, posted: await postToMarketing(lines.join("\n")) };
}

async function newsletterDraft(force: boolean) {
  const today = ptToday();
  if (!force && today.getUTCDate() > 7) return { skipped: "not the first Monday" };
  const month = today.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const key = `newsletter:${today.getUTCFullYear()}-${today.getUTCMonth() + 1}`;
  const { data: done } = await db.from("automation_state").select("key").eq("key", key).maybeSingle();
  if (done && !force) return { skipped: "already drafted" };
  const [posted, events, facts] = await Promise.all([
    calendarBetween(isoDay(addDays(today, -31)), isoDay(today)),
    upcomingEvents(),
    brainFacts("event recap impact students mentors chapters"),
  ]);
  const user = `TODAY: ${isoDay(today)}. Draft USM Pulse for ${month}. Under 300 words: 3 subject lines under 50 characters, a lead story (the month's best moment), Coming up (up to 3 events with dates), Read (one blog post if any), and ONE ask. Save it as a single post: platform Email, format Newsletter, publish_date = the second Tuesday of ${month}.

== POSTS FROM THE LAST 30 DAYS ==
${posted.map((p) => `${p.date} ${p.platform} ${p.format}: ${p.title} [${p.status}] reach ${p.reach ?? "?"}`).join("\n")}
== UPCOMING EVENTS ==
${events.text}
== FACTS (Current, vetted) ==
${facts}`;
  const out = await claudeTool(STUDIO_SYSTEM, user, SAVE_DRAFTS, 4000);
  const p = (out.input?.posts ?? [])[0];
  if (!p) throw new Error("model returned no newsletter");
  const url = await createDraftRow({ ...p, platform: "Email", format: "Newsletter" }, null);
  await db.from("automation_state").upsert({ key, value: { url } });
  const posted2 = await postToMarketing(`USM Pulse draft for ${month} is ready to review: <${url}|open in Notion>`);
  return { url, posted: posted2, model: out.model };
}

async function health() {
  const out: Record<string, unknown> = {};
  try { out.calendar = (await notion("POST", `/data_sources/${CALENDAR_DS}/query`, { page_size: 1 })).results?.length >= 0 ? "ok" : "?"; } catch (e) { out.calendar = (e as Error).message; }
  try { await notion("GET", `/blocks/${STRATEGY_PAGE}/children?page_size=1`); out.strategy = "ok"; } catch (e) { out.strategy = (e as Error).message; }
  try { await notion("POST", `/data_sources/${EVENTS_DS}/query`, { page_size: 1 }); out.events = "ok"; } catch (e) { out.events = (e as Error).message; }
  try { await notion("POST", `/data_sources/${HOOKS_DS}/query`, { page_size: 1 }); out.hooks = "ok"; } catch (e) { out.hooks = (e as Error).message; }
  out.slack_channel = await marketingChannel();
  out.auth = (await slack("auth.test", {})).ok ? "ok" : "bad token";
  out.anthropic = env("ANTHROPIC_API_KEY") ? "key set" : "missing";
  out.signing_secret = env("SLACK_SIGNING_SECRET") ? "set" : "missing";
  return out;
}

async function logRun(job: string, fn: () => Promise<unknown>) {
  const { data: run } = await db.from("automation_runs").insert({ fn: "usm-marketing", job, status: "running" }).select("id").single();
  try {
    const detail = await fn();
    // deno-lint-ignore no-explicit-any
    const posted = (detail as any)?.posted;
    const status = posted && posted.ok === false ? "error" : "ok";
    await db.from("automation_runs").update({ status, detail, error: posted?.ok === false ? posted.error : null, finished_at: new Date().toISOString() }).eq("id", run?.id);
    return detail;
  } catch (e) {
    await db.from("automation_runs").update({ status: "error", error: (e as Error).message, finished_at: new Date().toISOString() }).eq("id", run?.id);
    throw e;
  }
}

// ---------- slash command ----------
async function handleDraftCommand(params: URLSearchParams) {
  const brief = (params.get("text") ?? "").trim();
  const responseUrl = params.get("response_url") ?? "";
  const who = params.get("user_name") ?? "someone";
  const reply = (body: Record<string, unknown>) =>
    fetch(responseUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    const r = (await logRun("draft_command", () => draftPackage(brief, who))) as Awaited<ReturnType<typeof draftPackage>>;
    const lines = [
      `*Drafted ${r.posts.length} posts for:* ${brief.slice(0, 200)}`,
      ...r.posts.map((p) => `• ${p.date} ${p.platform}: <${p.url}|${p.title}>`),
      r.needs_human.length ? `*Needs a human:*\n${r.needs_human.slice(0, 8).map((n) => `• ${n}`).join("\n")}` : "",
      `All rows are *Draft* in the <${CALENDAR_URL}|Content Calendar>. Approve them there.`,
    ].filter(Boolean);
    await reply({ response_type: "in_channel", text: lines.join("\n") });
  } catch (e) {
    await reply({ response_type: "ephemeral", text: `Drafting failed: ${(e as Error).message}` });
  }
}

const HELP = "Usage: `/draft <brief>`, e.g. `/draft 13Hacks recap package. 92 checked in, 24 teams. Quote from Mahi: ...`\nI draft posts into the Notion Content Calendar as Draft rows. Nothing gets posted until you approve and publish it.";

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const raw = await req.text();

  // Portal: checks the person's own access token, never the cron secret.
  if (url.pathname.endsWith("/posts")) return await handlePosts(req, raw, { db, notion });

  // Slack slash command
  if (req.headers.get("x-slack-signature")) {
    if (!(await verifySlack(req, raw))) return new Response("bad signature", { status: 401 });
    const params = new URLSearchParams(raw);
    const text = (params.get("text") ?? "").trim();
    if (!text || text === "help") return json({ response_type: "ephemeral", text: HELP });
    // @ts-ignore EdgeRuntime is provided by Supabase
    EdgeRuntime.waitUntil(handleDraftCommand(params));
    return json({ response_type: "ephemeral", text: `On it. Drafting posts for: "${text.slice(0, 120)}". This takes about a minute.` });
  }

  // Cron
  const secret = env("CRON_SECRET");
  if (!secret || !timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);
  let body: Record<string, unknown> = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { /* ignore */ }
  const job = url.searchParams.get("job") ?? String(body.job ?? "");
  try {
    switch (job) {
      case "weekly_pulse": return json(await logRun(job, weeklyPulse));
      case "daily_queue": return json(await logRun(job, dailyQueue));
      case "newsletter_draft": return json(await logRun(job, () => newsletterDraft(body.force === true)));
      case "health": return json(await logRun(job, health));
      case "draft_test": return json(await logRun(job, () => draftPackage(String(body.brief ?? ""), "test")));
      default: return json({ error: "unknown job" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
