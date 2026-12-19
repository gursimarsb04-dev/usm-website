// second-brain-slack: Slack Events API webhook for the USM Second Brain.
// - url_verification challenge
// - verifies X-Slack-Signature (v0 HMAC-SHA256) with a 5 minute replay window; fails closed if SLACK_SIGNING_SECRET is missing
// - messages in SLACK_BRAINDUMP_CHANNEL_ID -> filed as unverified braindump
// - app_mention or DM -> grounded answer from hybrid search via Anthropic, posted in thread
import { adminClient, adminKey, embed, hybridSearch, ingestSource, supabaseUrl, timingSafeEqual, type SearchRow } from "./brain.ts";

const seen = new Map<string, number>();
function alreadySeen(eventId: string | undefined): boolean {
  if (!eventId) return false;
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 10 * 60_000) seen.delete(k);
  if (seen.has(eventId)) return true;
  seen.set(eventId, now);
  return false;
}

async function verifySlack(req: Request, rawBody: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const secret = Deno.env.get("SLACK_SIGNING_SECRET");
  if (!secret) return { ok: false, status: 503, error: "SLACK_SIGNING_SECRET not configured" };
  const ts = req.headers.get("x-slack-request-timestamp");
  const sig = req.headers.get("x-slack-signature");
  if (!ts || !sig) return { ok: false, status: 401, error: "Missing Slack signature headers" };
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 60 * 5) {
    return { ok: false, status: 401, error: "Stale Slack request" };
  }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("v0:" + ts + ":" + rawBody));
  const expected = "v0=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!timingSafeEqual(expected, sig)) return { ok: false, status: 401, error: "Invalid Slack signature" };
  return { ok: true };
}

async function slackApi(method: string, payload: Record<string, unknown>) {
  const token = Deno.env.get("SLACK_BOT_TOKEN");
  if (!token) {
    console.warn("SLACK_BOT_TOKEN not configured; skipping", method);
    return { ok: false, error: "no_token" };
  }
  const res = await fetch("https://slack.com/api/" + method, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "bad_json" }));
  if (!data.ok) console.warn("Slack API", method, "failed:", data.error);
  return data;
}

function chunkText(text: string, size = 1000): string[] {
  const clean = text.trim();
  if (clean.length <= size) return [clean];
  const out: string[] = [];
  let rest = clean;
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(". ", size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) out.push(rest.trim());
  return out;
}

async function fileBraindump(event: any, teamId: string | undefined) {
  const channel = event.channel as string;
  const ts = (event.ts ?? event.event_ts) as string;
  const text = String(event.text ?? "").trim();
  if (!text) return;
  const externalId = (teamId ? teamId + ":" : "") + channel + ":" + ts;
  const capturedAt = new Date(Number(ts) * 1000).toISOString();
  const permalink = "https://slack.com/archives/" + channel + "/p" + ts.replace(".", "");
  const parts = chunkText(text);
  const db = adminClient();
  await ingestSource(
    db,
    {
      source_type: "slack",
      external_id: externalId,
      title: "Slack braindump " + capturedAt.slice(0, 10) + ": " + text.slice(0, 60).replace(/\s+/g, " "),
      source_url: permalink,
      trust_level: "braindump",
      currency: "Current",
      author: event.user ?? null,
      captured_at: capturedAt,
      year: Number(capturedAt.slice(0, 4)),
    },
    parts.map((p, i) => ({ content: p, chunk_index: i, heading: i === 0 ? "Slack braindump (unverified)" : null })),
  );
  const reacted = await slackApi("reactions.add", { channel, timestamp: ts, name: "brain" });
  if (!reacted.ok) {
    await slackApi("chat.postMessage", {
      channel,
      thread_ts: ts,
      text: "Filed as an unverified braindump in the USM Second Brain. A director reviews braindumps before anything becomes verified.",
    });
  }
}

function formatContext(rows: (SearchRow & { rank: number })[]): string {
  return rows
    .map((r) => {
      const label = r.trust_level === "braindump" ? "UNVERIFIED BRAINDUMP" : r.trust_level.toUpperCase();
      const meta = [
        "source: " + (r.title ?? "untitled"),
        "type: " + r.source_type,
        "trust: " + label,
        r.year ? "year: " + r.year : null,
        "currency: " + r.currency,
        r.author ? "author: " + r.author : null,
        r.source_url ? "link: " + r.source_url : null,
      ].filter(Boolean).join(" | ");
      return "[" + r.rank + "] " + meta + (r.heading ? "\nHeading: " + r.heading : "") + "\n" + r.content;
    })
    .join("\n\n");
}

const SYSTEM_PROMPT = [
  "You are the USM Second Brain assistant for United Sikh Movement directors in Slack.",
  "Answer ONLY from the numbered context excerpts provided. If the context does not contain the answer, say you could not find it in the Second Brain and suggest who or which Notion database to check.",
  "Prefer verified sources (trust: VERIFIED or REVIEWED) over braindumps. If you use anything marked UNVERIFIED BRAINDUMP, clearly label it as an unverified braindump in your answer.",
  "Prefer Current records. If you use an Outdated record, say it is marked Outdated.",
  "Never invent statistics, dollar amounts, dates, names, or chapter counts. Quote numbers exactly as written in the context and cite the source.",
  "Never share passwords, donor gift amounts, personal phone numbers, home addresses, or student contact info.",
  "Cite sources inline with their title and link.",
  "For charts, visuals, or website content changes, do not attempt them here; point the director to the Director Dashboard.",
  "Sikhi or religious content needs a director's review before it is shared externally; mention that if relevant.",
  "Keep replies concise and in Slack mrkdwn (use *bold*, not **bold**).",
].join("\n");

async function answerQuestion(question: string): Promise<string> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  const rows = await hybridSearch(adminClient(), question, { match_count: 8, include_braindumps: true, filter_currency: null });
  if (!apiKey) {
    if (!rows.length) return "I could not find anything in the Second Brain for that yet.";
    const lines = rows.slice(0, 5).map((r: any) =>
      "• " + (r.trust_level === "braindump" ? "_(unverified braindump)_ " : "") + "*" + r.title + "*" +
      (r.currency && r.currency !== "Current" ? " _(" + r.currency + ")_" : "") + ": " +
      String(r.content).slice(0, 280).replace(/\s+/g, " ") + (r.source_url ? " <" + r.source_url + "|source>" : "")
    );
    return "Top Second Brain matches (AI summary not configured yet):\n" + lines.join("\n");
  }
  const model = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-4-5";
  const dashboard = Deno.env.get("DIRECTOR_DASHBOARD_URL");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 800,
      system: SYSTEM_PROMPT + (dashboard ? "\nDirector Dashboard: " + dashboard : ""),
      messages: [{
        role: "user",
        content: "Context excerpts:\n\n" + (rows.length ? formatContext(rows as any) : "(no matches)") + "\n\nQuestion: " + question,
      }],
    }),
  });
  if (!res.ok) {
    console.error("Anthropic error", res.status, await res.text().catch(() => ""));
    return "Sorry, I couldn't generate an answer right now. Please try again in a moment.";
  }
  const data = await res.json();
  const text = (data.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
  return text || "I could not find an answer in the Second Brain.";
}

function stripMentions(text: string): string {
  return text.replace(/<@[A-Z0-9]+(\|[^>]+)?>/g, " ").replace(/\s+/g, " ").trim();
}

async function handleEvent(payload: any) {
  const event = payload.event ?? {};
  if (event.bot_id || event.subtype || event.bot_profile) return; // ignore bots, edits, joins, etc. to prevent loops
  const braindumpChannel = Deno.env.get("SLACK_BRAINDUMP_CHANNEL_ID");
  const isMention = event.type === "app_mention";
  const isDM = event.type === "message" && event.channel_type === "im";
  const inBraindump = event.type === "message" && braindumpChannel && event.channel === braindumpChannel;

  if (isMention || isDM) {
    const q = stripMentions(String(event.text ?? ""));
    const thread = event.thread_ts ?? event.ts;
    if (!q) {
      await slackApi("chat.postMessage", { channel: event.channel, thread_ts: thread, text: "Ask me a question about USM and I'll look it up in the Second Brain." });
      return;
    }
    const answer = await answerQuestion(q);
    await slackApi("chat.postMessage", { channel: event.channel, thread_ts: thread, text: answer, unfurl_links: false });
    return;
  }
  if (inBraindump) {
    await fileBraindump(event, payload.team_id);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const rawBody = await req.text();
  const v = await verifySlack(req, rawBody);
  if (!v.ok) return new Response(v.error, { status: v.status });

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
    if (alreadySeen(payload.event_id)) return new Response("ok", { status: 200 });
    const work = handleEvent(payload).catch((e) => console.error("slack handler error", (e as Error).message));
    // Ack Slack within 3 seconds; finish work in the background.
    // @ts-ignore EdgeRuntime is provided by Supabase
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
      // @ts-ignore
      EdgeRuntime.waitUntil(work);
    } else {
      await work;
    }
    return new Response("ok", { status: 200 });
  }

  return new Response("ok", { status: 200 });
});

// referenced to keep imports explicit for type checking
void embed;
void adminKey;
void supabaseUrl;
