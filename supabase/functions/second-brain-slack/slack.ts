// Slack Web API helpers: signature verification, API calls, reactions, thread history, card posting.
import { timingSafeEqual } from "./brain.ts";
import { SECTION_LIMIT, splitForBlocks, truncate } from "./text.ts";

// deno-lint-ignore no-explicit-any
export type Block = Record<string, any>;
// deno-lint-ignore no-explicit-any
export type SlackResp = { ok: boolean; error?: string; [k: string]: any };

/** v0 HMAC-SHA256 over "v0:{ts}:{rawBody}", 5-minute replay window, fails closed without the secret. */
export async function verifySlack(
  req: Request,
  rawBody: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const secret = Deno.env.get("SLACK_SIGNING_SECRET");
  if (!secret) return { ok: false, status: 503, error: "SLACK_SIGNING_SECRET not configured" };
  const ts = req.headers.get("x-slack-request-timestamp");
  const sig = req.headers.get("x-slack-signature");
  if (!ts || !sig) return { ok: false, status: 401, error: "Missing Slack signature headers" };
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 60 * 5) {
    return { ok: false, status: 401, error: "Stale Slack request" };
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("v0:" + ts + ":" + rawBody));
  const expected = "v0=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!timingSafeEqual(expected, sig)) return { ok: false, status: 401, error: "Invalid Slack signature" };
  return { ok: true };
}

function token(): string | null {
  return Deno.env.get("SLACK_BOT_TOKEN") ?? null;
}

/** JSON POST for write methods (chat.*, reactions.*). */
export async function slackApi(method: string, payload: Record<string, unknown>): Promise<SlackResp> {
  const t = token();
  if (!t) {
    console.warn("SLACK_BOT_TOKEN not configured; skipping", method);
    return { ok: false, error: "no_token" };
  }
  try {
    const res = await fetch("https://slack.com/api/" + method, {
      method: "POST",
      headers: { Authorization: "Bearer " + t, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "bad_json" }));
    if (!data.ok) console.warn("Slack API", method, "failed:", data.error, data.response_metadata?.messages ?? "");
    return data;
  } catch (e) {
    console.error("Slack API", method, "network error:", (e as Error).message);
    return { ok: false, error: "network_error" };
  }
}

/** Form-encoded POST for read methods (conversations.replies, auth.test), which do not accept JSON bodies. */
export async function slackRead(method: string, params: Record<string, string | number | boolean>): Promise<SlackResp> {
  const t = token();
  if (!t) return { ok: false, error: "no_token" };
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) body.set(k, String(v));
  try {
    const res = await fetch("https://slack.com/api/" + method, {
      method: "POST",
      headers: { Authorization: "Bearer " + t, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await res.json().catch(() => ({ ok: false, error: "bad_json" }));
    if (!data.ok) console.warn("Slack API", method, "failed:", data.error);
    return data;
  } catch (e) {
    console.error("Slack API", method, "network error:", (e as Error).message);
    return { ok: false, error: "network_error" };
  }
}

let cachedBotUserId: string | null = null;
export async function botUserId(fromPayload?: string | null): Promise<string | null> {
  if (fromPayload) {
    cachedBotUserId = fromPayload;
    return fromPayload;
  }
  if (cachedBotUserId) return cachedBotUserId;
  const r = await slackRead("auth.test", {});
  if (r.ok && typeof r.user_id === "string") cachedBotUserId = r.user_id;
  return cachedBotUserId;
}

export async function react(channel: string, ts: string, name: string) {
  const r = await slackApi("reactions.add", { channel, timestamp: ts, name });
  return r.ok || r.error === "already_reacted";
}
export async function unreact(channel: string, ts: string, name: string) {
  const r = await slackApi("reactions.remove", { channel, timestamp: ts, name });
  return r.ok || r.error === "no_reaction";
}

export function permalink(channel: string, ts: string): string {
  return "https://slack.com/archives/" + channel + "/p" + ts.replace(".", "");
}

/** Plain text from a message's blocks (section/header/context/rich_text), falling back to `text`. */
// deno-lint-ignore no-explicit-any
export function messageText(m: any): string {
  const out: string[] = [];
  for (const b of (m?.blocks ?? []) as Block[]) {
    if (b.type === "header" && b.text?.text) out.push(b.text.text);
    else if (b.type === "section") {
      if (b.text?.text) out.push(b.text.text);
      for (const f of b.fields ?? []) if (f?.text) out.push(f.text);
    } else if (b.type === "context" && b.block_id !== "sb_footer" && b.block_id !== "sb_status") {
      for (const e of b.elements ?? []) if (e?.text) out.push(e.text);
    }
  }
  const fromBlocks = out.join("\n\n").trim();
  // Human messages carry rich_text blocks; their `text` field is the faithful version.
  return fromBlocks || String(m?.text ?? "").trim();
}

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Up to `max` prior messages in a thread, as alternating user/assistant turns.
 * Bot messages become assistant turns; human messages are prefixed with their Slack mention.
 */
export async function fetchThreadHistory(
  channel: string,
  threadTs: string,
  currentTs: string,
  botId: string | null,
  max = 15,
  allowedReplies?: ReadonlySet<string | null>,
): Promise<HistoryMessage[]> {
  const r = await slackRead("conversations.replies", { channel, ts: threadTs, limit: 200, inclusive: true });
  if (!r.ok || !Array.isArray(r.messages)) return [];
  // deno-lint-ignore no-explicit-any
  const msgs = (r.messages as any[])
    .filter((m) => m.ts !== currentTs && Number(m.ts) < Number(currentTs))
    .filter((m) => !m.subtype || m.subtype === "bot_message" || m.subtype === "thread_broadcast" || m.subtype === "file_share")
    .slice(-max);
  const turns: HistoryMessage[] = [];
  for (const m of msgs) {
    const isBot = Boolean(m.bot_id) || (botId !== null && m.user === botId);
    if (isBot && allowedReplies && !allowedReplies.has(m.ts)) continue;
    let text = messageText(m);
    if (!text) continue;
    text = truncate(text, 6000);
    const role: "user" | "assistant" = isBot ? "assistant" : "user";
    const content = isBot ? text : "<@" + (m.user ?? "someone") + ">: " + text.replace(/<@[A-Z0-9]+>/g, (x) => (botId && x === "<@" + botId + ">" ? "@USM Second Brain" : x));
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += "\n\n" + content;
    else turns.push({ role, content });
  }
  while (turns.length && turns[0].role === "assistant") turns.shift();
  return turns;
}

/** Section blocks for long mrkdwn, each under Slack's 3,000-char limit. */
export function sectionBlocks(mrkdwn: string, blockIdPrefix?: string): Block[] {
  return splitForBlocks(mrkdwn, SECTION_LIMIT).map((t, i) => {
    const b: Block = { type: "section", text: { type: "mrkdwn", text: t } };
    if (blockIdPrefix) b.block_id = blockIdPrefix + "_" + i;
    return b;
  });
}

function plainChunks(text: string, size = 3500): string[] {
  return splitForBlocks(text, size);
}

/** Text of blocks, for the plain-text fallback when Slack rejects the blocks. */
function blocksToPlain(blocks: Block[]): string {
  return blocks
    .filter((b) => b.type === "header" || b.type === "section")
    .map((b) => [b.text?.text ?? "", ...(b.fields ?? []).map((f: Block) => f.text)].filter(Boolean).join("\n"))
    .join("\n\n");
}

/**
 * Post a card into a thread. Splits into several messages if it exceeds Slack's 50-block limit
 * (the actions + footer always land on the last message, whose ts is returned for later chat.update).
 * If Slack rejects the blocks, re-posts the content as plain text and puts actions/footer in a small final message.
 */
export async function postCard(
  channel: string,
  threadTs: string,
  blocks: Block[],
  notificationText: string,
): Promise<{ ok: boolean; ts?: string; error?: string }> {
  const tailTypes = new Set(["actions"]);
  const tail = blocks.filter((b) => tailTypes.has(b.type) || b.block_id === "sb_footer" || b.block_id === "sb_status");
  const body = blocks.filter((b) => !tail.includes(b));
  const groups: Block[][] = [];
  const PER = 45;
  for (let i = 0; i < body.length; i += PER) groups.push(body.slice(i, i + PER));
  if (!groups.length) groups.push([]);
  if (groups[groups.length - 1].length + tail.length > 50) groups.push([]);
  groups[groups.length - 1].push(...tail);

  let lastTs: string | undefined;
  let failed: string | undefined;
  for (const g of groups) {
    const r = await slackApi("chat.postMessage", {
      channel,
      thread_ts: threadTs,
      text: truncate(notificationText, 300),
      blocks: g,
      unfurl_links: false,
      unfurl_media: false,
    });
    if (!r.ok) {
      failed = r.error ?? "unknown_error";
      break;
    }
    lastTs = r.ts;
  }
  if (!failed) return { ok: true, ts: lastTs };

  // Fallback: plain text for the content, then a minimal interactive message.
  console.warn("postCard falling back to plain text after", failed);
  for (const piece of plainChunks(blocksToPlain(body) || notificationText)) {
    const r = await slackApi("chat.postMessage", { channel, thread_ts: threadTs, text: piece, unfurl_links: false });
    if (r.ok) lastTs = r.ts;
  }
  if (tail.length) {
    const r = await slackApi("chat.postMessage", { channel, thread_ts: threadTs, text: "Actions for the draft above", blocks: tail });
    if (r.ok) lastTs = r.ts;
  }
  return lastTs ? { ok: true, ts: lastTs } : { ok: false, error: failed };
}

/**
 * Upload an image into a thread (files.getUploadURLExternal -> POST bytes -> files.completeUploadExternal).
 * Needs the files:write scope; returns { ok: false } (never throws) so callers fall back to the Drive link.
 */
export async function uploadImageToThread(
  channel: string,
  threadTs: string,
  filename: string,
  bytes: Uint8Array,
  title: string,
): Promise<{ ok: boolean; error?: string }> {
  const step1 = await slackRead("files.getUploadURLExternal", { filename, length: bytes.byteLength });
  if (!step1.ok || !step1.upload_url || !step1.file_id) return { ok: false, error: step1.error ?? "no_upload_url" };
  try {
    const up = await fetch(String(step1.upload_url), { method: "POST", body: new Blob([bytes.slice()]), headers: { "Content-Type": "application/octet-stream" } });
    if (!up.ok) return { ok: false, error: "upload HTTP " + up.status };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const done = await slackApi("files.completeUploadExternal", {
    files: [{ id: step1.file_id, title: truncate(title, 200) }],
    channel_id: channel,
    thread_ts: threadTs,
  });
  return done.ok ? { ok: true } : { ok: false, error: done.error };
}

export async function postText(channel: string, threadTs: string, text: string) {
  return await slackApi("chat.postMessage", { channel, thread_ts: threadTs, text, unfurl_links: false });
}

export async function postEphemeral(channel: string, user: string, threadTs: string | undefined, text: string) {
  return await slackApi("chat.postEphemeral", { channel, user, thread_ts: threadTs, text });
}

/** Download a Slack-hosted file with the bot token. Rejects HTML (Slack's login page when files:read is missing). */
export async function downloadSlackFile(url: string, maxBytes: number): Promise<Uint8Array> {
  const t = token();
  if (!t) throw new Error("SLACK_BOT_TOKEN not configured");
  const res = await fetch(url, { headers: { Authorization: "Bearer " + t }, redirect: "follow" });
  if (!res.ok) throw new Error("file download failed: HTTP " + res.status);
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("text/html")) throw new Error("file download returned HTML (check the files:read scope)");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > maxBytes) throw new Error("file too large");
  return buf;
}
