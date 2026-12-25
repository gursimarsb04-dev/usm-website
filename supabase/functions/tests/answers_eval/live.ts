// Opt-in. No Slack delivery, Drive writes, proposal creation or production migration.
// Uses the real legacy portal pipeline, which logs agent runs and incurs API costs.
import { cases, type Citation, evaluate } from "./cases.ts";
const url = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const profileId = Deno.env.get("ANSWERS_EVAL_PROFILE_ID");
if (!url || !key || !profileId) {
  console.error("Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ANSWERS_EVAL_PROFILE_ID (USM director).");
  Deno.exit(2);
}
const headers = { Authorization: "Bearer " + key, apikey: key, "Content-Type": "application/json" };
async function ask(question: string, threadTs: string) {
  const res = await fetch(url + "/functions/v1/usm-agent", {
    method: "POST",
    headers,
    body: JSON.stringify({ mode: "sync", trigger: "portal", channel: "portal", profileId, threadTs, question, evalOnly: true }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error("Ask HTTP " + res.status);
  const { text, status, run_id } = await res.json();
  if (status !== "done" || !run_id) throw new Error("No completed run");
  const r = await fetch(url + "/rest/v1/agent_runs?select=sources&id=eq." + encodeURIComponent(run_id), { headers });
  if (!r.ok) throw new Error("Evidence HTTP " + r.status);
  const [row] = await r.json();
  return { text: String(text), sources: row.sources as Citation[] };
}
const results = [];
for (const c of cases) {
  const thread = profileId + ":eval" + crypto.randomUUID().replaceAll("-", "");
  try {
    const prior = c.setup ? await ask(c.setup, thread) : null;
    const { text, sources } = await ask(c.question, thread);
    const pass = evaluate(c, text, sources, prior?.sources);
    results.push({ case: c.id, result: pass ? "PASS" : "FAIL", check: pass ? "" : c.expect });
  } catch (err) {
    results.push({ case: c.id, result: "FAIL", check: (err as Error).message });
  }
}
console.table(results);
if (results.some((r) => r.result === "FAIL")) Deno.exit(1);
