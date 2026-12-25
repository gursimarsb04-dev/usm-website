// Retrieval for the Slack bot, built on the live match_second_brain_chunks RPC (hybrid vector + keyword).
// Adds: strict Current + verified priority, Outdated exclusion unless the question is historical,
// and per-workflow "boost" queries so grant/ad/event answers always see the core reference docs.
import { redactPII } from "./pii.ts";
import { adminClient, embed, type SearchRow } from "./brain.ts";
import type { SourceRef } from "./store.ts";
import { asksAboutHistory, type Workflow } from "./text.ts";

export interface RankedRow extends SearchRow {
  rank: number;
}

const BOOST_QUERIES: Record<Workflow, string | null> = {
  answer: null,
  grants: "USM Nonprofit Master Narrative mission programs chapters reach Grant Writing Best Practices Draft Zero boilerplate",
  ads: "Google Ad Grants USM programs landing pages audience keywords Master Narrative",
  website: "USM website copy programs about page leaders_confirmed Sikhi review brand voice",
  event: "USM Event Promotion SOP review gates timeline email Instagram LinkedIn event listing",
};

async function rpc(query: string, embedding: number[], opts: { currency: string | null; braindumps: boolean; count: number }) {
  const { data, error } = await adminClient().rpc("match_second_brain_chunks", {
    query_embedding: JSON.stringify(embedding),
    match_count: opts.count,
    filter_currency: opts.currency,
    filter_topic: null,
    query_text: query,
    include_braindumps: opts.braindumps,
  });
  if (error) {
    console.error("match_second_brain_chunks failed:", error.message);
    return [] as SearchRow[];
  }
  return (data ?? []) as SearchRow[];
}

/** 0 = best. Verified/reviewed Current sources always outrank everything else. */
function tier(r: SearchRow): number {
  const vetted = r.trust_level === "verified" || r.trust_level === "reviewed";
  if (vetted && r.currency === "Current") return r.trust_level === "verified" ? 0 : 1;
  if (vetted && r.currency === "Unknown") return 2;
  if (r.trust_level === "braindump" && r.currency !== "Outdated") return 3;
  return 4; // Outdated
}

export interface Retrieval {
  rows: RankedRow[];
  historical: boolean;
}

export async function retrieve(query: string, workflow: Workflow, maxRows = 10): Promise<Retrieval> {
  const historical = asksAboutHistory(query);
  const q = query.slice(0, 1000);
  const emb = await embed(q);
  const boost = BOOST_QUERIES[workflow];
  const boostEmb = boost ? await embed(boost) : null;

  const [vetted, broad, boosted] = await Promise.all([
    rpc(q, emb, { currency: "Current", braindumps: false, count: 10 }),
    rpc(q, emb, { currency: null, braindumps: true, count: 12 }),
    boost && boostEmb ? rpc(boost, boostEmb, { currency: "Current", braindumps: false, count: 6 }) : Promise.resolve([] as SearchRow[]),
  ]);

  // Interleave by list position so the query's own matches lead, then dedupe by chunk.
  const seen = new Set<string>();
  const merged: { row: SearchRow; pos: number }[] = [];
  const lists = [vetted, broad, boosted];
  const longest = Math.max(...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const l of lists) {
      const r = l[i];
      if (r && !seen.has(r.chunk_id)) {
        seen.add(r.chunk_id);
        merged.push({ row: r, pos: merged.length });
      }
    }
  }

  const filtered = merged.filter(({ row }) => historical || row.currency !== "Outdated");
  filtered.sort((a, b) => tier(a.row) - tier(b.row) || a.pos - b.pos);

  const out: RankedRow[] = [];
  let braindumps = 0;
  for (const { row } of filtered) {
    if (row.trust_level === "braindump") {
      if (braindumps >= 3) continue;
      braindumps++;
    }
    out.push({
      ...row, rank: out.length + 1, title: redactPII(row.title).text, content: redactPII(row.content).text,
      source_url: row.source_url && redactPII(row.source_url).count ? null : row.source_url,
      notion_url: row.notion_url && redactPII(row.notion_url).count ? null : row.notion_url,
      heading: row.heading ? redactPII(row.heading).text : null,
    });
    if (out.length >= maxRows) break;
  }
  return { rows: out, historical };
}

export function formatContext(rows: RankedRow[]): string {
  if (!rows.length) return "(no matching Second Brain excerpts)";
  return rows
    .map((r) => {
      const label = r.trust_level === "braindump" ? "UNVERIFIED BRAINDUMP" : r.trust_level.toUpperCase();
      const meta = [
        "source: " + (r.title ?? "untitled"),
        "trust: " + label,
        "currency: " + r.currency,
        r.captured_at ? "captured: " + r.captured_at : null,
        r.year ? "year: " + r.year : null,
        r.source_url ? "link: " + r.source_url : null,
      ].filter(Boolean).join(" | ");
      return "[" + r.rank + "] " + meta + (r.heading ? "\nHeading: " + r.heading : "") + "\n" + r.content;
    })
    .join("\n\n");
}

/** Unique sources for the cited excerpt numbers (falls back to the top 3 if the model cited none). */
export function sourcesFor(rows: RankedRow[], cited: number[]): SourceRef[] {
  const pick = cited.length ? rows.filter((r) => cited.includes(r.rank)) : rows.slice(0, 3);
  const bySource = new Map<string, SourceRef>();
  for (const r of pick) {
    if (bySource.has(r.source_id)) continue;
    bySource.set(r.source_id, {
      n: r.rank,
      source_id: r.source_id,
      title: r.title,
      url: r.source_url ?? r.notion_url ?? null,
      trust_level: r.trust_level,
      currency: r.currency,
    });
  }
  return [...bySource.values()];
}
