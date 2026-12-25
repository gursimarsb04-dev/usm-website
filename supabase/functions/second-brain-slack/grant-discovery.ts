// Grant discovery (v3): decide when live web search is needed, and stop the bot from recommending
// grants USM already has in its pipeline (public.grants + grant records in the Second Brain).
import { adminClient } from "./brain.ts";
import type { RankedRow } from "./retrieval.ts";

export interface ExistingGrant {
  funder: string;
  title: string;
  stage?: string | null;
  source: "grants_table" | "second_brain";
}

/** "find me a new grant", "any open grants for youth orgs?", "research funders for our retreat". */
export function wantsGrantDiscovery(q: string): boolean {
  const s = q.toLowerCase();
  const grantish = /\b(grants?|funders?|foundations?|funding (opportunit\w+|sources?)|rfps?|nofos?)\b/.test(s);
  if (!grantish) return false;
  if (/\b(our grants?|pipeline|applied|submitted|status|already|due|deadlines?)\b/.test(s) && !/\b(new|discover|recommend)\b/.test(s)) return false;
  return /\b(find|discover|research|search|look(ing)? (up|for|into)|identify|suggest|recommend|source|scout|hunt|list|any|new|open|upcoming|current(ly)? open|available|apply (to|for))\b/.test(s) &&
    !/\b(draft zero template|boilerplate)\b/.test(s) || /\bnew grant\b/.test(s);
}

const NOISE = /\b(the|inc|incorporated|llc|corp|corporation|co|company|fund|foundation|foundations|trust|charitable|family|community|grants?|program|award|initiative|of|for|and|org)\b/g;

/** Comparable key for a funder or grant name: "The Sikh Coalition Foundation, Inc." -> "sikh coalition". */
export function normalizeFunder(name: string): string {
  return name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9\s]/g, " ").replace(NOISE, " ").replace(/\s+/g, " ").trim();
}

/** True when a candidate (funder and/or grant name) matches something USM already has. */
export function matchExistingGrant(candidate: string, existing: ExistingGrant[]): ExistingGrant | null {
  const c = normalizeFunder(candidate);
  if (c.length < 3) return null;
  for (const g of existing) {
    for (const name of [g.funder, g.title]) {
      const e = normalizeFunder(name);
      if (e.length < 3) continue;
      if (c === e) return g;
      // Containment on whole words only ("sikh coalition" vs "sikh coalition youth leadership").
      const cw = " " + c + " ";
      const ew = " " + e + " ";
      if (e.split(" ").length >= 2 && cw.includes(ew)) return g;
      if (c.split(" ").length >= 2 && ew.includes(cw)) return g;
    }
  }
  return null;
}

/** Split candidates into new vs already-in-pipeline. */
export function filterDuplicateGrants<T extends { name: string; funder?: string }>(candidates: T[], existing: ExistingGrant[]): { fresh: T[]; duplicates: { candidate: T; match: ExistingGrant }[] } {
  const fresh: T[] = [];
  const duplicates: { candidate: T; match: ExistingGrant }[] = [];
  for (const c of candidates) {
    const match = matchExistingGrant(c.funder ?? "", existing) ?? matchExistingGrant(c.name, existing);
    if (match) duplicates.push({ candidate: c, match });
    else fresh.push(c);
  }
  return { fresh, duplicates };
}

/** Grant-looking Second Brain sources (Notion grant pages, synced Grants sheet rows). */
export function grantsFromRows(rows: RankedRow[]): ExistingGrant[] {
  return rows
    .filter((r) => /\b(grant|funder|foundation|award|loi)\b/i.test((r.title ?? "") + " " + (r.heading ?? "")))
    .filter((r) => !/best practices|master narrative|template|draft zero/i.test(r.title ?? ""))
    .map((r) => ({ funder: r.title ?? "", title: r.heading ?? r.title ?? "", source: "second_brain" as const }));
}

export function dedupeExisting(list: ExistingGrant[]): ExistingGrant[] {
  const seen = new Set<string>();
  return list.filter((g) => {
    const k = normalizeFunder(g.funder) + "|" + normalizeFunder(g.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function formatExistingGrants(list: ExistingGrant[], max = 80): string {
  if (!list.length) return "(no existing grants found in public.grants or the Second Brain)";
  return list.slice(0, max).map((g) => "• " + g.funder + (g.title && g.title !== g.funder ? " — " + g.title : "") + (g.stage ? " (" + g.stage + ")" : "") + (g.source === "second_brain" ? " [Second Brain]" : "")).join("\n");
}

/** Real (non-example) grants in the portal pipeline. Fails soft. */
export async function loadExistingGrants(): Promise<ExistingGrant[]> {
  const { data, error } = await adminClient()
    .from("grants")
    .select("title, funder, stage")
    .eq("is_example", false)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (error) {
    console.warn("loadExistingGrants failed:", error.message);
    return [];
  }
  return (data ?? []).map((g) => ({ funder: String(g.funder ?? ""), title: String(g.title ?? ""), stage: g.stage ?? null, source: "grants_table" as const }));
}
