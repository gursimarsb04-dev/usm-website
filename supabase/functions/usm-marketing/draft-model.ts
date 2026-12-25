import { redactPII } from "../second-brain-slack/pii.ts";

// A failed attempt never reaches the Notion writer. Only parse a complete
// structured response, and preserve the actual model name for run logs.
export async function generateDrafts(
  primary: string,
  key: string,
  system: string,
  user: string,
  schema: unknown,
  send = fetch,
) {
  const errors: string[] = [];
  for (const model of new Set([primary, "claude-sonnet-5-5", "claude-haiku-5-5"])) {
    try {
      const res = await send("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: AbortSignal.timeout(35_000),
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          system,
          output_config: { effort: model === "claude-haiku-5-5" ? "medium" : "high", format: { type: "json_schema", schema } },
          messages: [{ role: "user", content: redactPII(user).text }],
        }),
      });
      if (res.status === 401 || res.status === 403) {
        errors.push(model + ": authorization failed");
        break;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data.stop_reason === "max_tokens") throw new Error("max_tokens, discarded incomplete drafts");
      if (data.stop_reason === "refusal") throw new Error("refusal, no drafts accepted");
      if (data.stop_reason !== "end_turn") throw new Error("unexpected stop reason");
      const text = data.content.filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
      const input = JSON.parse(text, (_k, v) => typeof v === "string" ? redactPII(v).text : v);
      if (!Array.isArray(input?.posts) || !Array.isArray(input?.needs_human)) throw new Error("missing draft fields");
      return { input, model, usage: data.usage };
    } catch (e) {
      const reason = e instanceof SyntaxError ? "invalid JSON" : (e as Error).message;
      errors.push(model + ": " + reason);
      console.warn("Draft generation failed:", model, reason);
    }
  }
  throw new Error("No complete draft response. " + errors.join(", "));
}
