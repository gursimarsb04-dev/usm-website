// #grants buttons and the App Home tab for the Slack bot (Phase 1).
// Card and permission logic is pure and shared (../_shared/grants.ts, ../_shared/grant-cards.ts);
// this file is the Supabase/Slack glue.
import { adminClient } from "./brain.ts";
import { buildCard } from "./cards.ts";
import { generateCard } from "./llm.ts";
import { sourceMapFromRows } from "./memory.ts";
import { redactPII } from "./pii.ts";
import { formatContext, retrieve, sourcesFor } from "./retrieval.ts";
import { type Block, postCard, postEphemeral, postText, react, slackApi, unreact } from "./slack.ts";
import { createOutput, trackThread, updateOutput } from "./store.ts";
import {
  buildDirectorHome,
  buildMemberHome,
  grantFactsForPrompt,
  type HomeData,
  isSingleGrantCard,
  patchGrantRow,
  rerenderGrantCard,
  stageLabel,
} from "../_shared/grant-cards.ts";
import {
  daysUntilDate,
  GRANT_STAGES,
  type GrantRow,
  isGrantStage,
  isRealGrant,
  requiredPermission,
  unpackValue,
} from "../_shared/grants.ts";
import { pushGrantToNotion } from "../_shared/notion.ts";
import type { Count } from "../second-brain-rhythms/lib.ts";

export function grantsChannelId(): string | null {
  return (Deno.env.get("SLACK_GRANTS_CHANNEL_ID") ?? "").trim() || null;
}

/** Strict director list for counts on App Home: unlike mayAct(), an unset list means nobody. */
export function isListedDirector(userId: string): boolean {
  const raw = (Deno.env.get("SLACK_DIRECTOR_USER_IDS") ?? "").trim();
  return Boolean(raw) && raw.split(",").map((s) => s.trim()).includes(userId);
}

const GRANT_COLS = "id, title, funder, amount, amount_note, currency, deadline, deadline_raw, deadline_needs_review, decision_date, " +
  "report_due, stage, notion_url, notion_page_id, notion_kind, requirements, pipeline_decision, is_placeholder, is_example, " +
  "draft_zero_checklist, slack_channel, slack_thread_ts";

export async function getGrant(id: string): Promise<GrantRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await adminClient().from("grants").select(GRANT_COLS).eq("id", id).maybeSingle();
  if (error) {
    console.error("getGrant failed:", error.message);
    return null;
  }
  return data as unknown as GrantRow | null;
}

async function updateGrant(id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { error } = await adminClient().from("grants").update(patch).eq("id", id);
  if (error) console.error("updateGrant failed:", error.message);
  return !error;
}

async function moveStage(id: string, stage: string, actor: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await adminClient().rpc("move_grant_stage_service", { p_grant_id: id, p_stage: stage, p_actor: actor });
  if (error) console.error("move_grant_stage_service failed:", error.message);
  return error ? { ok: false, error: error.message } : { ok: true };
}

// ───────────────────────────── Buttons ─────────────────────────────

export interface ActionCtx {
  // deno-lint-ignore no-explicit-any
  action: any;
  actionId: string;
  userId: string;
  channel: string;
  messageTs: string;
  threadTs: string;
  blocks: Block[];
  mayAct: (userId: string) => boolean;
}

/** Permission check for any button. Returns false (after telling the user) when they may not press it. */
export async function permitted(ctx: Pick<ActionCtx, "actionId" | "channel" | "userId" | "threadTs" | "mayAct">): Promise<boolean> {
  if (requiredPermission(ctx.actionId, ctx.channel, grantsChannelId()) === "member") return true;
  if (ctx.mayAct(ctx.userId)) return true;
  await postEphemeral(ctx.channel, ctx.userId, ctx.threadTs, "Only USM directors can use this button.");
  return false;
}

async function refreshMessage(ctx: ActionCtx, grant: GrantRow, statusLine: string) {
  if (!ctx.blocks.length) return void (await postText(ctx.channel, ctx.threadTs, statusLine));
  const blocks = isSingleGrantCard(ctx.blocks, grant.id) ? rerenderGrantCard(ctx.blocks, grant, statusLine) : patchGrantRow(ctx.blocks, grant.id, statusLine);
  const r = await slackApi("chat.update", { channel: ctx.channel, ts: ctx.messageTs, text: grant.title, blocks });
  if (!r.ok) await postText(ctx.channel, ctx.threadTs, statusLine);
}

export async function handleGrantAction(ctx: ActionCtx) {
  if (ctx.actionId === "grant_open_portal") return; // URL button: Slack opens the link; nothing to do.
  if (!(await permitted(ctx))) return;

  const raw = ctx.action.selected_option?.value ?? ctx.action.value ?? ctx.action.selected_options?.[0]?.value ?? "";
  const packed = unpackValue(raw) ?? unpackValue(ctx.action.block_id?.split(":")[1] ?? "");
  const grant = packed ? await getGrant(packed.grantId) : null;
  if (!grant) {
    await postEphemeral(ctx.channel, ctx.userId, ctx.threadTs, "I couldn't find that grant any more. It may have been removed from the pipeline.");
    return;
  }
  const by = "<@" + ctx.userId + ">";

  switch (ctx.actionId) {
    case "grant_draft_loi":
      return await draftLoi(ctx, grant);
    case "grant_pull_questions": {
      await trackThread(ctx.channel, ctx.threadTs, "grants");
      await postText(
        ctx.channel,
        ctx.threadTs,
        "📋 Paste the funder's application questions for *" + grant.title.replace(/[*_~`<>]/g, "") +
          "* in this thread as text, one per line, with any word or character limits. I'll draft answers from the Second Brain, " +
          "with [Director to confirm] wherever a fact is missing. (Uploaded files are not read in grant threads yet: paste the text.)",
      );
      return;
    }
    case "grant_move_stage": {
      const stage = packed?.value ?? "";
      if (!isGrantStage(stage)) return;
      if (stage === grant.stage) return;
      const r = await moveStage(grant.id, stage, ctx.userId);
      if (!r.ok) return void (await postEphemeral(ctx.channel, ctx.userId, ctx.threadTs, "Couldn't move the stage: " + r.error));
      const fresh = (await getGrant(grant.id)) ?? { ...grant, stage };
      await refreshMessage(ctx, fresh, `➡️ ${by} moved this to *${stageLabel(stage)}* (was ${stageLabel(grant.stage)}) · Notion not updated until someone presses Sync to Notion`);
      return;
    }
    case "grant_sync_notion": {
      const r = await pushGrantToNotion(grant);
      if (!r.ok) return void (await postEphemeral(ctx.channel, ctx.userId, ctx.threadTs, "Sync to Notion failed: " + r.error));
      await updateGrant(grant.id, { notion_last_synced_at: new Date().toISOString() });
      await refreshMessage(ctx, grant, `🔄 ${by} synced to Notion: ${r.pushed.join(", ")} (${stageLabel(grant.stage)})`);
      return;
    }
    case "grant_add_pipeline": {
      await updateGrant(grant.id, { pipeline_decision: "added" });
      let moved = "";
      if (grant.stage === "research") {
        const r = await moveStage(grant.id, "selected", ctx.userId);
        moved = r.ok ? " and moved it to *Selected*" : " (stage move failed: " + r.error + ")";
      }
      const fresh = (await getGrant(grant.id)) ?? grant;
      await refreshMessage(ctx, fresh, `➕ ${by} added *${grant.title.replace(/[*_~`<>]/g, "")}* to the pipeline${moved}`);
      return;
    }
    case "grant_skip": {
      await updateGrant(grant.id, { pipeline_decision: "skipped" });
      const fresh = (await getGrant(grant.id)) ?? grant;
      await refreshMessage(ctx, fresh, `⏭️ ${by} skipped *${grant.title.replace(/[*_~`<>]/g, "")}* · left out of countdowns and digests`);
      return;
    }
    case "grant_checklist": {
      const items = Array.isArray(grant.draft_zero_checklist) ? grant.draft_zero_checklist : [];
      // deno-lint-ignore no-explicit-any
      const selected = new Set((ctx.action.selected_options ?? []).map((o: any) => unpackValue(o.value)?.value).filter(Boolean));
      const next = items.map((c, i) => ({ ...c, done: selected.has(String(i)) }));
      await updateGrant(grant.id, { draft_zero_checklist: next });
      const done = next.filter((c) => c.done).length;
      await refreshMessage(ctx, { ...grant, draft_zero_checklist: next }, `☑️ ${by} updated the Draft Zero checklist · ${done}/${next.length} done`);
      return;
    }
    default:
      console.warn("unknown grant action", ctx.actionId);
  }
}

/** Draft LOI: the existing grants workflow, seeded with the grant row. Saved so Shorten / Save work on it. */
async function draftLoi(ctx: ActionCtx, grant: GrantRow) {
  await react(ctx.channel, ctx.messageTs, "eyes");
  try {
    const facts = redactPII(grantFactsForPrompt(grant)).text;
    const question = "Draft a complete Letter of Inquiry (LOI) for this grant opportunity. Use the USM Nonprofit Master Narrative and the " +
      "Grant Boilerplate SOP / Grant Writing Best Practices from the excerpts for structure and wording, include the Organization " +
      "boilerplate block, and respect any funder requirements below. Use only these pipeline facts and the excerpts; write " +
      "[Director to confirm] for anything missing (amount requested, program budget, outcomes).\n\nPIPELINE FACTS\n" + facts;
    const searchQuery = "USM Nonprofit Master Narrative Grant Boilerplate SOP letter of inquiry LOI " + [grant.funder, grant.notion_kind]
      .filter(Boolean).join(" ");
    const retrieval = await retrieve(searchQuery, "grants");
    const { card: raw } = await generateCard({
      history: [],
      question,
      userId: ctx.userId,
      contextText: formatContext(retrieval.rows),
      websiteCopy: "",
      workflowHint: "grants",
      historical: false,
    });
    raw.workflow = "grants";
    raw.body = redactPII(raw.body).text;
    const sources = sourcesFor(retrieval.rows, raw.sources_used);
    const preview = buildCard(raw, sources, null);
    const outputId = await createOutput({
      category: "grant",
      title: raw.title,
      content: preview.content,
      requested_by: ctx.userId,
      slack_channel: ctx.channel,
      slack_thread_ts: ctx.threadTs,
      sources,
      // source_map: thread citation memory, so follow-ups on this LOI resolve [n] against these excerpts.
      metadata: { workflow: "grants", grant_id: grant.id, kind: "loi", needs_confirm: preview.needsConfirm, source_map: sourceMapFromRows(retrieval.rows) },
    });
    const card = buildCard(raw, sources, outputId);
    const posted = await postCard(ctx.channel, ctx.threadTs, card.blocks, raw.title);
    if (!posted.ok) throw new Error("could not post LOI: " + posted.error);
    if (outputId && posted.ts) await updateOutput(outputId, { slack_message_ts: posted.ts });
    await trackThread(ctx.channel, ctx.threadTs, "grants");
    if (!grant.slack_thread_ts) await updateGrant(grant.id, { slack_channel: ctx.channel, slack_thread_ts: ctx.threadTs });
    await unreact(ctx.channel, ctx.messageTs, "eyes");
    await react(ctx.channel, ctx.messageTs, "white_check_mark");
  } catch (e) {
    console.error("draft LOI failed:", (e as Error).stack ?? (e as Error).message);
    await unreact(ctx.channel, ctx.messageTs, "eyes");
    await postText(ctx.channel, ctx.threadTs, "⚠️ Sorry, I couldn't draft that LOI. Please try again in a moment.");
  }
}

// ───────────────────────────── App Home ─────────────────────────────

// deno-lint-ignore no-explicit-any
type Filter = (q: any) => any;

async function count(table: string, filter: Filter = (q) => q): Promise<Count> {
  const { count: n, error } = await filter(adminClient().from(table).select("id", { count: "exact" })).limit(1);
  if (error) {
    console.warn(`home count ${table} failed:`, error.code, error.message);
    return null;
  }
  return typeof n === "number" ? n : null;
}

const INTAKE: Array<[string, string]> = [
  ["ssa_applications", "SSA applications"],
  ["support_requests", "Chapter support requests"],
  ["registrations", "Event registrations"],
  ["network_signups", "Network signups"],
  ["program_interest", "Program interest"],
  ["affiliation_requests", "Affiliation requests"],
  ["newsletter_subscribers", "Newsletter subscribers"],
  ["form_responses", "Form responses"],
];

export async function loadHomeData(now: Date): Promise<HomeData> {
  const db = adminClient();
  const d7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const d14 = new Date(now.getTime() - 14 * 86_400_000).toISOString();
  const in30 = new Date(now.getTime() + 30 * 86_400_000).toISOString();

  const grantsQ = db.from("grants").select("id, title, funder, amount, stage, deadline, deadline_needs_review, currency, pipeline_decision, is_placeholder, is_example");
  const eventsQ = db.from("events").select("title, starts_at").eq("is_current", true).neq("status", "rejected")
    .gte("starts_at", now.toISOString()).lte("starts_at", in30).order("starts_at").limit(50);
  const flagsQ = count("second_brain_review_flags", (q) => q.eq("status", "open"));
  const sourcesQ = db.from("second_brain_sources").select("currency, last_synced_at").limit(10000);
  const runsQ = db.from("slack_rhythm_runs").select("job, status, started_at").order("started_at", { ascending: false }).limit(5);
  const stagedQ = Promise.all(["pending_approval", "edit_requested", "approved_queued", "published"].map(async (s) =>
    [s, await count("staged_website_updates", (q) => q.eq("status", s))] as [string, Count]
  ));
  const intakeQ = Promise.all(INTAKE.map(async ([t, label]) => ({
    label,
    current: await count(t, (q) => q.gte("created_at", d7)),
    previous: await count(t, (q) => q.gte("created_at", d14).lt("created_at", d7)),
  })));

  const [grantsR, eventsR, openFlags, sourcesR, runsR, staged, intake] = await Promise.all([grantsQ, eventsQ, flagsQ, sourcesQ, runsQ, stagedQ, intakeQ]);

  let grants: HomeData["grants"] = { due14: null, unclear: null, byStage: null };
  if (!grantsR.error) {
    const live = ((grantsR.data ?? []) as unknown as GrantRow[]).filter(isRealGrant);
    const active = live.filter((g) => g.currency !== "Outdated" && g.pipeline_decision !== "skipped");
    grants = {
      due14: active.filter((g) => g.deadline && !["submitted", "awarded", "declined", "reporting_due"].includes(g.stage))
        .filter((g) => {
          const n = daysUntilDate(String(g.deadline).slice(0, 10), now);
          return n >= 0 && n <= 14;
        }).length,
      unclear: active.filter((g) => g.deadline_needs_review && !["awarded", "declined"].includes(g.stage)).length,
      byStage: GRANT_STAGES.map((s) => [s, live.filter((g) => g.stage === s).length] as [string, number]),
    };
  }

  let byCurrency: Array<[string, number]> | null = null;
  let latestSync: string | null = null;
  if (!sourcesR.error) {
    const m = new Map<string, number>();
    for (const s of sourcesR.data ?? []) {
      m.set(s.currency ?? "Unknown", (m.get(s.currency ?? "Unknown") ?? 0) + 1);
      if (s.last_synced_at && (!latestSync || s.last_synced_at > latestSync)) latestSync = s.last_synced_at;
    }
    byCurrency = [...m.entries()].sort((a, b) => b[1] - a[1]);
  }

  const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  return {
    grants,
    staged,
    events: eventsR.error
      ? { count: null, next: null }
      : { count: (eventsR.data ?? []).length, next: (eventsR.data ?? []).map((e) => ({ title: e.title, date: dateFmt.format(new Date(e.starts_at)) })) },
    intake,
    brain: { byCurrency, openFlags, latestSync },
    runs: runsR.error ? null : (runsR.data ?? []).map((r) => ({ job: r.job, status: r.status, at: r.started_at })),
  };
}

export async function publishHome(userId: string) {
  const blocks = isListedDirector(userId) ? buildDirectorHome(await loadHomeData(new Date()), new Date()) : buildMemberHome();
  const r = await slackApi("views.publish", { user_id: userId, view: { type: "home", blocks } });
  if (!r.ok) console.warn("views.publish failed:", r.error);
}
