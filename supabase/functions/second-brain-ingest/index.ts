// second-brain-ingest: service-role only. Embeds chunks with gte-small and upserts a source + its chunks.
import { adminClient, bearerToken, corsHeaders, HttpError, ingestSource, isServiceCaller, json } from "./brain.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = bearerToken(req);
  if (!(await isServiceCaller(token))) return json({ error: "Unauthorized" }, 401);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const db = adminClient();
  try {
    // Batch mode: { items: [{ source, chunks }, ...] }
    if (Array.isArray(body?.items)) {
      if (body.items.length > 25) return json({ error: "Max 25 items per batch" }, 400);
      const results = [];
      for (const item of body.items) {
        try {
          results.push({ ok: true, title: item?.source?.title, ...(await ingestSource(db, item?.source, item?.chunks, { mode: item?.mode })) });
        } catch (e) {
          const status = e instanceof HttpError ? e.status : 500;
          results.push({ ok: false, title: item?.source?.title, status, error: (e as Error).message });
        }
      }
      return json({ results });
    }
    const result = await ingestSource(db, body?.source, body?.chunks, { mode: body?.mode });
    return json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("ingest error", (e as Error).message);
    return json({ error: (e as Error).message }, 500);
  }
});
