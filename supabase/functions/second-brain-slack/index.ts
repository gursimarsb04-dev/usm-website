// second-brain-slack v2: Slack Events API + Interactivity webhook for the USM Second Brain.
//
// Reliability
// - Slack retries (X-Slack-Retry-Num) are acknowledged immediately and dropped.
// - Every request is signature-verified (v0 HMAC, 5-minute window), events AND interactive payloads.
// - Work runs in EdgeRuntime.waitUntil after a fast 200; durable dedup (slack_event_dedup) keyed on
//   channel+ts means an app_mention and its twin message event can never both get a reply.
// Conversation
// - app_mention / DM -> reply in thread with full thread history (conversations.replies, ~15 msgs).
// - Follow-ups in threads the bot is already in (slack_bot_threads) get answered without re-tagging.
// - Short/referential follow-ups are rewritten into standalone search queries (fast Haiku call).
// - #braindump: only TOP-LEVEL human messages (text and .txt/.md/.pdf files) are filed as braindumps.
// Live data (v3)
// - Bounded tool loop: read-only Google Drive / Sheets tools (if GOOGLE_SERVICE_ACCOUNT_JSON is set) and,
//   for grant discovery, Anthropic web search + a check against USM's existing grants.
// - Thread citation memory: each reply stores its exact numbered source map; follow-ups keep those numbers.
// Cards
// - Block Kit cards with workflow buttons and a Sources + Trust footer; long text auto-split under 3,000 chars.
import { adminClient, ingestSource } from "./brain.ts";
import {
  type ActionId,
  buildCard,
  buildShortCard,
  fileIngestCard,
  fileSkippedCard,
  helpCard,
  updateCardBlocks,
} from "./cards.ts";
import { fileKind, ingestSlackFile, type SlackFile } from "./files.ts";
import { googleConfigured } from "./google.ts";
import { dedupeExisting, type ExistingGrant, formatExistingGrants, grantsFromRows, loadExistingGrants, wantsGrantDiscovery } from "./grant-discovery.ts";
import { grantsChannelId, handleGrantAction, permitted, publishHome } from "./grants.ts";
import { generateCard, rewriteQuery, shortenTo250 } from "./llm.ts";
import { formatThreadMemory, maxIndex, offsetRows, type PriorReply, sourceMapFromRows, sourcesFromMap } from "./memory.ts";
import { describeRedactions, redactPII } from "./pii.ts";
import { formatContext, retrieve } from "./retrieval.ts";
import { downloadDriveImage, ToolContext } from "./tools.ts";
import {
  type Block,
  botUserId,
  fetchThreadHistory,
  type HistoryMessage,
  permalink,
  postCard,
  postEphemeral,
  postText,
  react,
  slackApi,
  unreact,
  uploadImageToThread,
  verifySlack,
} from "./slack.ts";
import {
  approveStagedUpdate,
  categoryFor,
  claimOnce,
  createOutput,
  createReviewFlag,
  createStagedUpdate,
  getOutput,
  getTrackedThread,
  loadThreadReplies,
  loadKnownSheets,
  loadWebsiteCopy,
  setStagedMessageTs,
  trackThread,
  updateOutput,
} from "./store.ts";
import {
  chunkText,
  isHelpRequest,
  isReferential,
  mentionedUsers,
  routeWorkflow,
  stripMentions,
  type Workflow,
} from "./text.ts";
import { agentRuntimeEnabled, handOff, STOPPED_NOTE } from "./agent-route.ts";

/** Threads idle longer than this stop getting automatic (untagged) replies. */
const TRACKED_THREAD_TTL_MS = 14 * 86400_000;

function background(work: Promise<unknown>) {
  const guarded = work.catch((e) => console.error("background task error:", (e as Error).stack ?? (e as Error).message));
  // @ts-ignore EdgeRuntime is provided by the Supabase Edge Runtime
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
    // @ts-ignore see above
    EdgeRuntime.waitUntil(guarded);
    return null;
  }
  return guarded; // local dev: caller awaits
}

const ok = () => new Response("", { status: 200 });

/** Optional allowlist: comma-separated Slack user IDs who may press Save / Approve / Flag. Unset = everyone in the workspace. */
function mayAct(userId: string): boolean {
  const raw = Deno.env.get("SLACK_DIRECTOR_USER_IDS");
  if (!raw || !raw.trim()) return true;
  return raw.split(",").map((s) => s.trim()).filter(Boolean).includes(userId);
}

// ───────────────────────────── Events ─────────────────────────────

// deno-lint-ignore no-explicit-any
async function handleEvent(payload: any) {
  const event = payload.event ?? {};
  // App Home tab: directors get live counts, everyone else a short help view.
  if (event.type === "app_home_opened") {
    if (event.tab === "home" && event.user) await publishHome(String(event.user));
    return;
  }
  const bot = await botUserId(payload.authorizations?.[0]?.user_id ?? null);
  // Never react to bots (including ourselves): prevents reply loops.
  if (event.bot_id || event.bot_profile || (bot && event.user === bot)) return;
  if (event.subtype && event.subtype !== "file_share" && event.subtype !== "thread_broadcast") return;
  if (!event.channel || !event.ts) return;

  const text = String(event.text ?? "");
  const mentionsBot = bot ? text.includes("<@" + bot + ">") : false;
  const isTopLevel = !event.thread_ts || event.thread_ts === event.ts;
  const braindumpChannel = Deno.env.get("SLACK_BRAINDUMP_CHANNEL_ID");

  if (event.type === "app_mention") return await respond(event, bot);

  if (event.type !== "message") return;
  if (event.channel_type === "im") return await respond(event, bot);
  if (mentionsBot) return; // the app_mention event for this same message handles it

  if (!isTopLevel) {
    // Thread reply without a tag: answer only in threads the bot is already part of,
    // and not when the human is clearly talking to a colleague.
    const tracked = await getTrackedThread(event.channel, event.thread_ts);
    if (!tracked) return;
    if (Date.now() - new Date(tracked.updated_at).getTime() > TRACKED_THREAD_TTL_MS) return;
    if (mentionedUsers(text).some((u) => u !== bot)) return;
    return await respond(event, bot);
  }

  // Top-level message in #braindump: file it. (Thread replies never reach here.)
  if (braindumpChannel && event.channel === braindumpChannel) {
    if (!(await claimOnce("ingest:" + event.channel + ":" + event.ts))) return;
    await fileBraindump(event, payload.team_id);
  }
}

// deno-lint-ignore no-explicit-any
async function respond(event: any, bot: string | null) {
  const channel = event.channel as string;
  const ts = event.ts as string;
  const threadTs = (event.thread_ts ?? event.ts) as string;
  if (!(await claimOnce("reply:" + channel + ":" + ts))) return;

  await react(channel, ts, "eyes");
  try {
    const question = stripMentions(String(event.text ?? ""));
    if (isHelpRequest(question)) {
      await postCard(channel, threadTs, helpCard(), "USM Second Brain: what I can do");
      await trackThread(channel, threadTs, null);
      await finishReaction(channel, ts, true);
      return;
    }
    if (!question) {
      await postText(channel, threadTs, "Ask me anything about USM, or say `help` to see the 4 director workflows.");
      await finishReaction(channel, ts, true);
      return;
    }

    // Managed Agents runtime (off unless AGENT_RUNTIME=managed; anything it declines comes back here).
    if (agentRuntimeEnabled()) {
      const route = await handOff({ channel, threadTs, ts, slackUser: String(event.user ?? ""), question });
      if (route === "agent") return; // usm-agent posts the reply and swaps the reaction
      if (route === "stopped") {
        await postText(channel, threadTs, STOPPED_NOTE);
        await finishReaction(channel, ts, true);
        return;
      }
    }

    const inThread = Boolean(event.thread_ts) && event.thread_ts !== event.ts;
    const [history, tracked, priorReplies] = await Promise.all([
      inThread ? fetchThreadHistory(channel, threadTs, ts, bot) : Promise.resolve([] as HistoryMessage[]),
      inThread ? getTrackedThread(channel, threadTs) : Promise.resolve(null),
      inThread ? loadThreadReplies(channel, threadTs) : Promise.resolve([] as PriorReply[]),
    ]);

    // Decide the workflow and a good search query.
    // In #grants, anything the router doesn't place is a grants request.
    const fallback: Workflow = channel === grantsChannelId() ? "grants" : "answer";
    const routed = routeWorkflow(question);
    let searchQuery = question;
    let workflow: Workflow = routed ?? (history.length && tracked?.last_workflow ? tracked.last_workflow : fallback);
    if (history.length && isReferential(question)) {
      const rw = await rewriteQuery(history, question, tracked?.last_workflow ?? null);
      searchQuery = rw.query;
      workflow = routed ?? rw.workflow ?? tracked?.last_workflow ?? fallback;
      console.log("rewrote query:", JSON.stringify(question), "->", JSON.stringify(searchQuery), "workflow:", workflow);
    }

    // Live grant discovery: web search + the existing-grant check (skip what USM already applied to).
    const discovery = (workflow === "grants" || routed === null) && wantsGrantDiscovery(question);
    if (discovery) workflow = "grants";

    const drive = googleConfigured();
    const [retrieval, websiteCopy, pipelineGrants, knownSheets] = await Promise.all([
      retrieve(searchQuery, workflow),
      workflow === "website" ? loadWebsiteCopy() : Promise.resolve(""),
      discovery ? loadExistingGrants() : Promise.resolve([] as ExistingGrant[]),
      drive ? loadKnownSheets() : Promise.resolve([]),
    ]);

    // Thread citation memory: the latest reply's numbered sources keep their numbers; new excerpts follow.
    const prior = priorReplies[0]?.sources ?? [];
    const rows = offsetRows(retrieval.rows, maxIndex(prior));
    const newEntries = sourceMapFromRows(rows);
    const existingGrants = discovery ? dedupeExisting([...pipelineGrants, ...grantsFromRows(rows)]) : [];
    const ctx = new ToolContext(Math.max(maxIndex(prior), maxIndex(newEntries)) + 1, existingGrants);

    const gen = await generateCard({
      history,
      question,
      userId: event.user ?? null,
      contextText: formatContext(rows),
      websiteCopy,
      workflowHint: workflow,
      historical: retrieval.historical,
      threadMemory: formatThreadMemory(priorReplies, question),
      existingGrants: discovery ? formatExistingGrants(existingGrants) : undefined,
      tools: { drive, web: discovery, grantCheck: discovery, knownSheets, ctx },
    });
    const raw = gen.card;
    for (const w of gen.webSources.slice(0, 8)) {
      raw.sources_used.push(ctx.addSource({ title: w.title, url: w.url, snippet: "", kind: "web" }));
    }
    if (ctx.calls.length) console.log("tool calls:", JSON.stringify(ctx.calls));
    // Output-side PII pass (belt and braces on top of the prompt rules).
    raw.body = redactPII(raw.body).text;
    raw.website_change.proposed_copy = redactPII(raw.website_change.proposed_copy).text;

    const cited = new Set(raw.sources_used);
    // Stored with the reply so a later "where did you get that?" resolves against exactly these excerpts.
    const sourceMap = [...prior.filter((e) => cited.has(e.index)), ...newEntries, ...ctx.sources];
    const sources = sourcesFromMap([...newEntries, ...prior, ...ctx.sources], raw.sources_used);
    const preview = buildCard(raw, sources, null);
    const outputId = await createOutput({
      category: categoryFor(raw.workflow),
      title: raw.title,
      content: preview.content,
      requested_by: event.user ?? null,
      slack_channel: channel,
      slack_thread_ts: threadTs,
      sources,
      metadata: {
        workflow: raw.workflow,
        search_query: searchQuery,
        needs_confirm: preview.needsConfirm,
        ad_set: raw.workflow === "ads" ? raw.ad_set : undefined,
        source_map: sourceMap,
        tool_calls: ctx.calls.length ? ctx.calls : undefined,
      },
    });

    let stagedId: string | null = null;
    if (raw.workflow === "website" && outputId) {
      const wc = raw.website_change;
      stagedId = await createStagedUpdate({
        page: wc.target_page,
        section: wc.target_section || "[Director to confirm]",
        summary: wc.change_summary || raw.title,
        current_copy: wc.current_copy,
        proposed_copy: wc.proposed_copy || "[Director to confirm]",
        review_flags: wc.review_flags,
        requested_by: event.user ?? null,
        slack_channel: channel,
        slack_thread_ts: threadTs,
        output_id: outputId,
      });
      if (stagedId) await updateOutput(outputId, { staged_update_id: stagedId });
    }

    const card = buildCard(raw, sources, outputId);
    const posted = await postCard(channel, threadTs, card.blocks, raw.title);
    if (!posted.ok) throw new Error("could not post reply: " + posted.error);
    if (outputId && posted.ts) await updateOutput(outputId, { slack_message_ts: posted.ts });
    if (stagedId && posted.ts) await setStagedMessageTs(stagedId, posted.ts);
    if (raw.drive_image_file_id) await attachDriveImage(channel, threadTs, raw.drive_image_file_id, ctx);
    await trackThread(channel, threadTs, raw.workflow);
    await finishReaction(channel, ts, true);
  } catch (e) {
    console.error("respond failed:", (e as Error).stack ?? (e as Error).message);
    await postText(channel, threadTs, "⚠️ Sorry, I hit an error generating that. Please try again in a moment. (Logged for the tech team.)");
    await finishReaction(channel, ts, false);
  }
}

/** Upload a preview of a Drive photo the tools actually returned. The card already has the Drive link. */
async function attachDriveImage(channel: string, threadTs: string, fileId: string, ctx: ToolContext) {
  if (!ctx.images.has(fileId)) {
    console.warn("drive_image_file_id not among tool results; skipping preview:", fileId);
    return;
  }
  try {
    const img = await downloadDriveImage(fileId);
    const name = redactPII(img.file.name).text;
    const up = await uploadImageToThread(channel, threadTs, name, img.bytes, name);
    if (!up.ok) console.warn("image preview upload skipped (Drive link stays in the card):", up.error);
  } catch (e) {
    console.warn("image preview failed (Drive link stays in the card):", (e as Error).message);
  }
}

async function finishReaction(channel: string, ts: string, success: boolean) {
  await unreact(channel, ts, "eyes");
  await react(channel, ts, success ? "white_check_mark" : "warning");
}

// deno-lint-ignore no-explicit-any
async function fileBraindump(event: any, teamId: string | undefined) {
  const channel = event.channel as string;
  const ts = event.ts as string;
  const link = permalink(channel, ts);
  const text = String(event.text ?? "").trim();
  let filedSomething = false;

  if (text) {
    const redaction = redactPII(text);
    const capturedAt = new Date(Number(ts) * 1000).toISOString();
    const parts = chunkText(redaction.text);
    if (parts.length) {
      await ingestSource(
        adminClient(),
        {
          source_type: "slack",
          external_id: (teamId ? teamId + ":" : "") + channel + ":" + ts,
          title: "Slack braindump " + capturedAt.slice(0, 10) + ": " + redaction.text.slice(0, 60).replace(/\s+/g, " "),
          source_url: link,
          trust_level: "braindump",
          currency: "Current",
          author: event.user ?? null,
          captured_at: capturedAt,
          year: Number(capturedAt.slice(0, 4)),
        },
        parts.map((p, i) => ({ content: p, chunk_index: i, heading: i === 0 ? "Slack braindump (unverified)" : null })),
      );
      filedSomething = true;
      if (redaction.count) console.log("braindump text redactions:", describeRedactions(redaction));
    }
  }

  const files = (Array.isArray(event.files) ? event.files : []) as SlackFile[];
  for (const f of files) {
    const name = String(f.name ?? f.title ?? "file");
    if (!fileKind(f)) {
      await slackApi("chat.postMessage", { channel, thread_ts: ts, text: "Skipped " + name, blocks: fileSkippedCard(name, "only .txt, .md and .pdf files are filed for now") });
      continue;
    }
    try {
      await react(channel, ts, "eyes");
      const r = await ingestSlackFile(f, { teamId, channel, ts, user: event.user ?? null, permalink: link });
      await slackApi("chat.postMessage", {
        channel,
        thread_ts: ts,
        text: "Filed " + r.filename + " (" + r.chunks + " chunks)",
        blocks: fileIngestCard({ filename: r.filename, chunks: r.chunks, redactions: r.redactions, truncated: r.truncated, permalink: link }),
      });
      filedSomething = true;
    } catch (e) {
      console.error("file ingest failed:", name, (e as Error).message);
      await slackApi("chat.postMessage", { channel, thread_ts: ts, text: "Could not file " + name, blocks: fileSkippedCard(name, (e as Error).message) });
    }
  }
  if (files.length) await unreact(channel, ts, "eyes");
  if (filedSomething) await react(channel, ts, "brain");
}

// ───────────────────────────── Interactivity ─────────────────────────────

// deno-lint-ignore no-explicit-any
async function handleBlockActions(payload: any) {
  const action = payload.actions?.[0];
  if (!action) return;
  const actionId = action.action_id as ActionId;
  const userId = payload.user?.id as string;
  const channel = (payload.channel?.id ?? payload.container?.channel_id) as string;
  const messageTs = (payload.message?.ts ?? payload.container?.message_ts) as string;
  const threadTs = (payload.message?.thread_ts ?? messageTs) as string;
  const blocks = (payload.message?.blocks ?? []) as Block[];
  if (!channel || !messageTs || !userId) return;
  if (!(await claimOnce("action:" + channel + ":" + messageTs + ":" + actionId + ":" + userId + ":" + action.action_ts))) return;

  // #grants buttons carry a grant id, not a saved-output id: handle them before getOutput.
  if (String(actionId).startsWith("grant_")) {
    await handleGrantAction({ action, actionId, userId, channel, messageTs, threadTs, blocks, mayAct });
    return;
  }

  // Outside #grants every button is director-gated, as before. In #grants, Shorten to 250 is open to members.
  if (!(await permitted({ actionId, channel, userId, threadTs, mayAct }))) return;
  const output = await getOutput(String(action.value ?? ""));
  if (!output) {
    await postEphemeral(channel, userId, threadTs, "I couldn't find that draft any more. Ask me to regenerate it.");
    return;
  }
  const workflow = (output.metadata?.workflow ?? "answer") as Workflow;
  const update = async (statusLine: string, remove?: ActionId[]) => {
    if (!blocks.length) return;
    const r = await slackApi("chat.update", {
      channel,
      ts: messageTs,
      text: output.title,
      blocks: updateCardBlocks(blocks, actionId, statusLine, remove),
    });
    if (!r.ok) await postText(channel, threadTs, statusLine);
  };

  switch (actionId) {
    case "save_to_brain": {
      if (output.second_brain_source_id) {
        await update("🧠 Already in the Second Brain");
        return;
      }
      const redaction = redactPII(output.title + "\n\n" + output.content);
      const parts = chunkText(redaction.text, 1000).slice(0, 200);
      const now = new Date();
      const r = await ingestSource(
        adminClient(),
        {
          source_type: "slack",
          external_id: "slack-saved-output:" + output.id,
          title: "Director-approved: " + output.title,
          source_url: permalink(channel, messageTs),
          trust_level: "verified",
          currency: "Current",
          author: userId,
          captured_at: now.toISOString(),
          year: now.getUTCFullYear(),
          topics: ["director-approved", output.category],
        },
        parts.map((p, i) => ({ content: p, chunk_index: i, heading: i === 0 ? "Director-approved " + output.category.replace("_", " ") + " (saved from Slack)" : null })),
      );
      await updateOutput(output.id, {
        status: output.status === "draft" ? "saved" : output.status,
        saved_by: userId,
        saved_at: now.toISOString(),
        second_brain_source_id: r.source_id,
      });
      await update("🧠 Saved to Second Brain by <@" + userId + "> · " + r.chunks + " chunk" + (r.chunks === 1 ? "" : "s") + ", Verified (Current)");
      return;
    }
    case "save_ad_queue": {
      await updateOutput(output.id, { status: "ad_queue", saved_by: userId, saved_at: new Date().toISOString() });
      await update("📥 Saved to Ad Queue by <@" + userId + ">");
      return;
    }
    case "approve_staged_update": {
      if (output.staged_update_id) await approveStagedUpdate(output.staged_update_id, userId);
      await updateOutput(output.id, { status: "approved_queued", saved_by: userId, saved_at: new Date().toISOString() });
      await update("✅ Approved & queued by <@" + userId + "> · no live site change was made", ["approve_staged_update"]);
      return;
    }
    case "flag_outdated": {
      const sources = Array.isArray(output.sources) ? output.sources : [];
      await createReviewFlag({
        note: "Flagged from Slack card: " + output.title,
        source_ids: sources.map((s) => s.source_id).filter(Boolean),
        source_titles: sources.map((s) => s.title).filter(Boolean),
        output_id: output.id,
        flagged_by: userId,
        slack_channel: channel,
        slack_thread_ts: threadTs,
      });
      await update("🚩 Flagged outdated by <@" + userId + "> · logged for director review (" + sources.length + " source" + (sources.length === 1 ? "" : "s") + ")");
      return;
    }
    case "shorten_250": {
      await react(channel, messageTs, "eyes");
      try {
        const short = await shortenTo250(output.title, output.content);
        short.body = redactPII(short.body).text;
        const childId = await createOutput({
          category: output.category,
          title: short.title + " (250 words)",
          content: short.body,
          requested_by: userId,
          slack_channel: channel,
          slack_thread_ts: threadTs,
          sources: output.sources ?? [],
          metadata: {
            workflow: workflow === "event" ? "answer" : workflow,
            shortened_from: output.id,
            words: short.words,
            source_map: output.metadata?.source_map,
          },
          parent_output_id: output.id,
        });
        const posted = await postCard(channel, threadTs, buildShortCard(short.title, short.body, short.words, output.sources ?? [], childId, workflow), short.title);
        if (childId && posted.ts) await updateOutput(childId, { slack_message_ts: posted.ts });
        await trackThread(channel, threadTs, workflow);
        await unreact(channel, messageTs, "eyes");
        await react(channel, messageTs, "white_check_mark");
      } catch (e) {
        console.error("shorten failed:", (e as Error).message);
        await unreact(channel, messageTs, "eyes");
        await postText(channel, threadTs, "⚠️ Sorry, I couldn't shorten that one. Please try again.");
      }
      return;
    }
    default:
      console.warn("unknown action_id", actionId);
  }
}

// ───────────────────────────── HTTP entry ─────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // Slack retried because an earlier delivery was slow: the first delivery is already being handled.
  if (req.headers.get("x-slack-retry-num")) {
    console.log("dropping Slack retry", req.headers.get("x-slack-retry-num"), req.headers.get("x-slack-retry-reason"));
    return new Response("", { status: 200, headers: { "X-Slack-No-Retry": "1" } });
  }

  const rawBody = await req.text();
  const v = await verifySlack(req, rawBody);
  if (!v.ok) return new Response(v.error, { status: v.status });

  const contentType = req.headers.get("content-type") ?? "";
  // Interactivity: application/x-www-form-urlencoded with a JSON `payload` field.
  if (contentType.includes("application/x-www-form-urlencoded")) {
    // deno-lint-ignore no-explicit-any
    let payload: any;
    try {
      payload = JSON.parse(new URLSearchParams(rawBody).get("payload") ?? "");
    } catch {
      return new Response("Invalid payload", { status: 400 });
    }
    if (payload?.type === "block_actions") {
      const p = background(handleBlockActions(payload));
      if (p) await p;
    }
    return ok();
  }

  // deno-lint-ignore no-explicit-any
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  if (payload.type === "url_verification") {
    return new Response(JSON.stringify({ challenge: payload.challenge }), { headers: { "Content-Type": "application/json" } });
  }

  if (payload.type === "event_callback") {
    const p = background((async () => {
      if (payload.event_id && !(await claimOnce("event:" + payload.event_id))) return;
      await handleEvent(payload);
    })());
    if (p) await p;
    return ok();
  }

  return ok();
});
