// second-brain-search: service key or signed-in director. Hybrid (vector + keyword) search over the Second Brain.
import { adminClient, corsHeaders, hybridSearch, json, requireServiceOrDirector } from "./brain.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const auth = await requireServiceOrDirector(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  let body: any = {};
  if (req.method === "POST") {
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
  } else {
    const u = new URL(req.url);
    body = Object.fromEntries(u.searchParams.entries());
    if (body.include_braindumps !== undefined) body.include_braindumps = body.include_braindumps !== "false";
  }

  const query = typeof body?.query === "string" ? body.query.trim() : "";
  if (!query) return json({ error: "query is required" }, 400);
  if (query.length > 1000) return json({ error: "query too long (max 1000 chars)" }, 400);

  const include = body?.include_braindumps === undefined ? true : !(body.include_braindumps === false || body.include_braindumps === "false");
  // Default: search across Current, Outdated and Unknown so Outdated records still surface, labeled with their currency.
  // Pass filter_currency: "Current" to restrict.
  const filter_currency = body?.filter_currency === undefined ? null : body.filter_currency;

  try {
    const results = await hybridSearch(adminClient(), query, {
      match_count: body?.match_count ?? 8,
      include_braindumps: include,
      filter_currency,
      filter_topic: body?.filter_topic ?? null,
    });
    return json({ query, caller: auth.kind, count: results.length, results });
  } catch (e) {
    console.error("search error", (e as Error).message);
    return json({ error: (e as Error).message }, 500);
  }
});
