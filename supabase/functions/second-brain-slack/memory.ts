// Thread citation memory: every bot reply stores the exact numbered source list it was given
// (second_brain_saved_outputs.metadata.source_map, keyed by slack_channel + slack_thread_ts +
// slack_message_ts). On a threaded follow-up the latest reply's numbers are kept as-is ([7] still
// means the same excerpt), new search results are numbered after them, and the stored excerpts are
// put in front of the model, so "where did you get 472?" resolves against what was actually cited.
import type { RankedRow } from "./retrieval.ts";
import type { SourceRef } from "./store.ts";
import { truncate } from "./text.ts";

export type SourceKind = "second_brain" | "sheet" | "drive" | "doc" | "web";

export interface SourceMapEntry {
  index: number;
  title: string;
  url: string | null;
  snippet: string;
  kind: SourceKind;
  source_id?: string | null;
  trust_level?: string;
  currency?: string;
}

export interface PriorReply {
  message_ts: string | null;
  title: string;
  content: string;
  created_at?: string;
  sources: SourceMapEntry[];
}

const SNIPPET_CHARS = 700;

export function sourceMapFromRows(rows: RankedRow[]): SourceMapEntry[] {
  return rows.map((r) => ({
    index: r.rank,
    title: r.title ?? "untitled",
    url: r.source_url ?? r.notion_url ?? null,
    snippet: truncate(((r.heading ? r.heading + ": " : "") + r.content).replace(/\s+/g, " ").trim(), SNIPPET_CHARS),
    kind: "second_brain",
    source_id: r.source_id,
    trust_level: r.trust_level,
    currency: r.currency,
  }));
}

/** Validates a stored source map (older replies have none). */
export function readSourceMap(v: unknown): SourceMapEntry[] {
  if (!Array.isArray(v)) return [];
  const out: SourceMapEntry[] = [];
  for (const e of v) {
    // deno-lint-ignore no-explicit-any
    const x = e as any;
    const index = Number(x?.index);
    if (!Number.isInteger(index) || index < 1) continue;
    out.push({
      index,
      title: String(x.title ?? "untitled"),
      url: x.url ? String(x.url) : null,
      snippet: String(x.snippet ?? ""),
      kind: (["second_brain", "sheet", "drive", "doc", "web"].includes(x.kind) ? x.kind : "second_brain") as SourceKind,
      source_id: x.source_id ?? null,
      trust_level: x.trust_level ? String(x.trust_level) : undefined,
      currency: x.currency ? String(x.currency) : undefined,
    });
  }
  return out;
}

export function maxIndex(entries: SourceMapEntry[]): number {
  return entries.reduce((m, e) => Math.max(m, e.index), 0);
}

/** Renumber freshly retrieved rows so they start after `offset` (prior reply's numbers stay stable). */
export function offsetRows(rows: RankedRow[], offset: number): RankedRow[] {
  return offset ? rows.map((r) => ({ ...r, rank: r.rank + offset })) : rows;
}

/** [7], [ 7 ], "source 7", "citation #7", "ref 7" */
export function citedIndexes(q: string): number[] {
  const out = new Set<number>();
  for (const m of q.matchAll(/\[\s*(\d{1,3})\s*\]/g)) out.add(Number(m[1]));
  for (const m of q.matchAll(/\b(?:source|citation|cite|ref(?:erence)?|footnote)\s*#?\s*(\d{1,3})\b/gi)) out.add(Number(m[1]));
  return [...out];
}

/** Figures a director might ask about: "472", "1,200", "38%", "$5,000". */
export function figuresIn(q: string): string[] {
  const out = new Set<string>();
  for (const m of q.matchAll(/(?<![\w[])\$?\d[\d,]*(?:\.\d+)?%?(?![\w\]])/g)) {
    const digits = m[0].replace(/[^\d]/g, "");
    if (digits.length >= 2 && !/^(19|20)\d\d$/.test(m[0])) out.add(m[0].replace(/^\$/, ""));
  }
  return [...out];
}

export function isCitationFollowUp(q: string): boolean {
  return citedIndexes(q).length > 0 ||
    /\b(where (did|does|do|is|was) [^?\n]{0,50}?\b(get|come from|find|found)\b|where did (you|that|this|it) (get|come|find)|where('?s| is| does) (that|this|it) (from|come)|what('?s| is) (the|your) source|which (doc|document|source|sheet|file)|how do (you|we) know|source for|cite|citation|back (that|this) up|verify (that|this))\b/i
      .test(q);
}

function norm(s: string): string {
  return s.replace(/[,\s]/g, "").toLowerCase();
}

export interface CitationResolution {
  entry: SourceMapEntry;
  reply: PriorReply;
  reason: string;
}

/**
 * Which stored sources a follow-up is pointing at: explicit [n] against the most recent reply first,
 * then any figure in the question that appears in a stored excerpt (most recent reply first).
 */
export function resolveCitations(question: string, replies: PriorReply[]): CitationResolution[] {
  const out: CitationResolution[] = [];
  const seen = new Set<string>();
  const add = (reply: PriorReply, entry: SourceMapEntry, reason: string) => {
    const k = (reply.message_ts ?? reply.title) + ":" + entry.index;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ entry, reply, reason });
  };
  const latest = replies[0];
  for (const n of citedIndexes(question)) {
    const e = latest?.sources.find((s) => s.index === n);
    if (e && latest) add(latest, e, "you asked about [" + n + "]");
  }
  for (const fig of figuresIn(question)) {
    const f = norm(fig);
    for (const r of replies) {
      for (const e of r.sources) if (norm(e.snippet).includes(f)) add(r, e, "excerpt contains \"" + fig + "\"");
    }
  }
  return out;
}

/**
 * Context block for the model: the latest reply's exact numbered sources (same numbers stay valid),
 * older replies' sources for reference, and any direct resolutions of [n] / figures in the question.
 */
export function formatThreadMemory(replies: PriorReply[], question: string): string {
  if (!replies.length || !replies.some((r) => r.sources.length)) return "";
  const lines: string[] = [];
  const [latest, ...older] = replies;
  lines.push(
    "THREAD SOURCE MEMORY: the exact numbered sources behind your earlier replies in this thread.",
    "The numbers below for your most recent reply are still valid in THIS answer: [n] here means exactly what it meant there. When the director asks where a figure or a citation came from, answer from these stored excerpts (quote the excerpt and give its title/link); never re-map an old [n] to a different document, and never contradict your earlier reply without saying what changed.",
  );
  if (latest.sources.length) {
    lines.push("", "Most recent reply: \"" + latest.title + "\"");
    for (const s of latest.sources) lines.push(fmtEntry(s));
  }
  for (const r of older) {
    if (!r.sources.length) continue;
    lines.push("", "Earlier reply: \"" + r.title + "\" (its numbers are NOT reused; refer to these by title)");
    for (const s of r.sources) lines.push(fmtEntry(s, "earlier "));
  }
  const hits = resolveCitations(question, replies);
  if (hits.length) {
    lines.push("", "DIRECT MATCHES FOR THIS QUESTION:");
    for (const h of hits.slice(0, 6)) {
      lines.push("• " + h.reason + " → " + (h.reply === latest ? "[" + h.entry.index + "] " : "earlier reply \"" + h.reply.title + "\" source ") + h.entry.title + (h.entry.url ? " (" + h.entry.url + ")" : ""));
    }
  } else if (isCitationFollowUp(question)) {
    const figs = figuresIn(question);
    if (figs.length) {
      lines.push("", "NOTE: \"" + figs.join("\", \"") + "\" does not appear in any stored excerpt. If your earlier reply stated it, say plainly that the cited excerpts do not contain it, and mark it [Director to confirm] (or check the live Google Sheets if the tools are available).");
    }
  }
  return lines.join("\n");
}

function fmtEntry(s: SourceMapEntry, prefix = ""): string {
  const meta = [s.kind === "second_brain" ? (s.trust_level ?? "") + (s.currency ? "/" + s.currency : "") : s.kind, s.url ? "link: " + s.url : ""]
    .filter(Boolean).join(" | ");
  return (prefix ? "(" + prefix + "#" + s.index + ")" : "[" + s.index + "]") + " " + s.title + (meta ? " | " + meta : "") + "\n    excerpt: " + s.snippet;
}

/** Footer sources for the cited numbers across the whole map (prior + new + live tools). */
export function sourcesFromMap(entries: SourceMapEntry[], cited: number[], fallbackTop = 3): SourceRef[] {
  const byIndex = new Map(entries.map((e) => [e.index, e]));
  let pick = cited.map((n) => byIndex.get(n)).filter(Boolean) as SourceMapEntry[];
  if (!pick.length) pick = entries.filter((e) => e.kind === "second_brain").slice(0, fallbackTop);
  const out = new Map<string, SourceRef>();
  for (const e of pick) {
    const key = e.source_id || e.url || e.title;
    if (out.has(key)) continue;
    out.set(key, {
      n: e.index,
      source_id: e.source_id ?? "",
      title: e.title,
      url: e.url,
      trust_level: e.kind === "second_brain" ? (e.trust_level ?? "unknown") : e.kind === "web" ? "web" : "google_live",
      currency: e.kind === "second_brain" ? (e.currency ?? "Unknown") : "Current",
    });
  }
  return [...out.values()];
}
