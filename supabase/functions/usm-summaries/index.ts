// usm-summaries: fills record_summaries ("What we know") for people and organizations whose row is
// stale (027 marks it stale when the record or its timeline changes). Each summary is written from
// summary_input(): that record's own fields, links and latest timeline only, never person_private.
// A summary with any figure the input does not contain is not stored.
//
// Called hourly by pg_cron through public.invoke_usm_summaries() with header x-cron-secret.
// Deploy with --no-verify-jwt. Secrets: CRON_SECRET, ANTHROPIC_API_KEY; optional USM_SUMMARY_MODEL.
//   ?limit=N   records per run (default 25, max 100)
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import { adminClient, timingSafeEqual } from "../second-brain-slack/brain.ts";
import { checkSummary, inputHash, providerUnavailable, SUMMARY_ATTEMPTS, summaryFailure, SUMMARY_SYSTEM } from "./lib.ts";

const MODEL = Deno.env.get("USM_SUMMARY_MODEL") ?? "claude-sonnet-5-5";
const json = (b: unknown, status = 200) => Response.json(b, { status });

Deno.serve(async (req) => {
  const secret = (Deno.env.get("CRON_SECRET") ?? "").trim();
  if (!secret) return json({ error: "CRON_SECRET not configured" }, 503);
  if (!timingSafeEqual(req.headers.get("x-cron-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "ANTHROPIC_API_KEY not configured" }, 503);

  const limit = Math.min(Math.max(Number(new URL(req.url).searchParams.get("limit")) || 25, 1), 100);
  const db = adminClient();
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 30_000 });
  const { data: due, error } = await db.from("record_summaries").select("subject_type, subject_id, source_hash, error, attempt_count")
    .eq("stale", true).lt("attempt_count", SUMMARY_ATTEMPTS).lte("retry_after", new Date().toISOString())
    .order("attempt_count").order("generated_at", { ascending: true, nullsFirst: true }).limit(limit);
  if (error) return json({ error: error.message }, 500);

  let written = 0, unchanged = 0, failed = 0;
  for (const row of due ?? []) {
    const key = { subject_type: row.subject_type, subject_id: row.subject_id };
    const { data: input, error: inErr } = await db.rpc("summary_input", { p_type: row.subject_type, p_id: row.subject_id });
    if (inErr) {
      failed++;
      await db.from("record_summaries").update(summaryFailure(row.attempt_count, "Could not load summary input")).match(key).eq("stale", true);
      continue;
    }
    if (!input?.record) {
      // The record is gone (merged or deleted): drop its summary row.
      await db.from("record_summaries").delete().match(key);
      continue;
    }
    const hash = await inputHash(input);
    if (hash === row.source_hash && !row.error) {
      await db.from("record_summaries").update({ stale: false }).match(key);
      unchanged++;
      continue;
    }
    try {
      const r = await client.messages.create({
        model: MODEL,
        max_tokens: 2000,
        output_config: { effort: "low" },
        system: SUMMARY_SYSTEM,
        messages: [{ role: "user", content: JSON.stringify(input) }],
      });
      if (r.stop_reason !== "end_turn") throw new Error("Incomplete summary: " + r.stop_reason);
      const text = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
      const checked = checkSummary(text, input);
      if (!checked.ok) throw new Error(checked.error);
      await db.from("record_summaries").update({
        summary: checked.summary, source_hash: hash, model: MODEL, stale: false, generated_at: new Date().toISOString(), error: null,
      }).match(key);
      written++;
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionError || providerUnavailable(e)) {
        return json({ error: "Summary provider unavailable", written, unchanged, failed }, 503);
      }
      failed++;
      await db.from("record_summaries").update(summaryFailure(row.attempt_count, (e as Error).message)).match(key).eq("stale", true);
    }
  }
  return json({ checked: due?.length ?? 0, written, unchanged, failed });
});
