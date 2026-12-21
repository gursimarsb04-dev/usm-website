// Pure text helpers for the Slack bot. No network or Deno APIs, so they are unit-testable.

/** Slack rejects section text over 3,000 chars; stay under with headroom. */
export const SECTION_LIMIT = 2900;

/**
 * Convert common Markdown that models emit into Slack mrkdwn, then un-glue headings/bullets that were
 * run onto the previous sentence. Leaves fenced code untouched. Patterns use [ \t], never \s, so they
 * can't swallow the newlines between paragraphs.
 */
export function toSlackMrkdwn(md: string): string {
  const parts = md.replace(/\r\n/g, "\n").split(/(```[\s\S]*?```)/g);
  return parts
    .map((p) => {
      if (p.startsWith("```")) return p;
      const converted = p
        .replace(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, (_m, h: string) => "*" + h.replace(/\*+/g, "").trim() + "*")
        .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, "<$2|$1>")
        .replace(/\*\*([^*\n]+?)\*\*/g, "*$1*")
        .replace(/__([^_\n]+?)__/g, "_$1_")
        .replace(/^([ \t]*)[-*][ \t]+/gm, "$1• ")
        .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "──────────");
      return fixGluedHeadings(converted);
    })
    .join("")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * Repair text where a heading, bullet or numbered step was glued onto the end of the previous line,
 * e.g. "[9].Step 2: Draft Zero", "[5].Next step:", "folder.Closest thing available:",
 * "not held [1].What happened", "done. • next item". Slack links (<...>) and `code` are left alone.
 */
export function fixGluedHeadings(text: string): string {
  const saved: string[] = [];
  const protect = (m: string) => {
    saved.push(m);
    return "\uE000" + (saved.length - 1) + "\uE000";
  };
  let t = text.replace(/<[^<>\n]+>|`[^`\n]+`|https?:\/\/[^\s<>]+|\bwww\.[^\s<>]+/g, protect);

  // 1. Sentence end / citation glued straight onto a capitalised word ("[9].Step 2", "folder.Closest",
  //    "[1]What happened"). A heading-like remainder gets its own paragraph; prose just gets a space.
  t = t.replace(/([a-z0-9\])"'’”*_][.!?]|\])(\*?[A-Z][a-z])/g, (m, a: string, b: string, offset: number, whole: string) => {
    const rest = whole.slice(offset + a.length).split("\n")[0];
    const heading = b.startsWith("*") || looksLikeHeading(rest);
    if (a === "]") return heading ? a + "\n\n" + b : m;
    return a + (heading ? "\n\n" : " ") + b;
  });

  // 2. Bold heading sitting at the end of a sentence's line: "...[5]. *Next steps*" -> own paragraph.
  t = t.replace(/([.!?\]])[ \t]+(\*[A-Z][^*\n]{1,80}\*:?)[ \t]*(?=\n|$)/g, "$1\n\n$2");

  // 3. Bullets and numbered steps run onto the previous line.
  t = t.replace(/([^\n•])[ \t]+(•[ \t])/g, "$1\n$2");
  t = t.replace(/([^\d\s][.!?]|\])[ \t]*(\d{1,2}[).][ \t]+\*?[A-Z])/g, "$1\n$2");

  // 4. A bold heading line needs a blank line above it when it follows text.
  t = t.replace(/([^\n])\n(\*[A-Z][^*\n]{1,80}\*:?[ \t]*\n)/g, "$1\n\n$2");

  return t.replace(/\uE000(\d+)\uE000/g, (_m, i: string) => saved[Number(i)]);
}

/** Short title-ish line or "Label:" prefix: "Step 2: Draft Zero", "Next step:", "What happened". */
function looksLikeHeading(line: string): boolean {
  const s = line.replace(/\*/g, "").trim();
  if (/^[A-Z][A-Za-z0-9'’ /&()-]{0,40}:/.test(s)) return true;
  return s.length <= 48 && !/[.!?]$/.test(s) && s.split(/\s+/).length <= 7;
}

function hardSplit(line: string, max: number): string[] {
  const out: string[] = [];
  let rest = line;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^ /, "");
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Split long mrkdwn into pieces of at most `max` chars, preferring paragraph breaks,
 * then line breaks, then spaces. Code fences cut across pieces are closed and reopened.
 */
export function splitForBlocks(text: string, max = SECTION_LIMIT): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const budget = max - 8; // room to close/reopen a ``` fence
  // Each unit remembers the separator that preceded it in the original text.
  const units: { text: string; sep: string }[] = [];
  for (const para of clean.split(/\n{2,}/)) {
    let first = true;
    const lines = para.length <= budget ? [para] : para.split("\n");
    for (const line of lines) {
      const segs = line.length <= budget ? [line] : hardSplit(line, budget);
      for (const seg of segs) {
        units.push({ text: seg, sep: first ? "\n\n" : seg === segs[0] ? "\n" : " " });
        first = false;
      }
    }
  }
  // Re-join units greedily up to the budget.
  const pieces: string[] = [];
  let cur = "";
  for (const u of units) {
    const joined = cur ? cur + u.sep + u.text : u.text;
    if (cur && joined.length > budget) {
      pieces.push(cur);
      cur = u.text;
    } else {
      cur = joined;
    }
  }
  if (cur) pieces.push(cur);

  // Balance ``` fences across pieces.
  let open = false;
  return pieces.map((p) => {
    let s = open ? "```\n" + p : p;
    const fences = (p.match(/```/g) ?? []).length;
    if (fences % 2 === 1) open = !open;
    if (open) s += "\n```";
    return s;
  });
}

/** Paragraph-aware chunking for Second Brain ingestion (same shape the live bot uses). */
export function chunkText(text: string, size = 1000): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const out: string[] = [];
  let rest = clean;
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(". ", size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) out.push(rest.trim());
  return out.filter(Boolean);
}

export function wordCount(text: string): number {
  return (text.replace(/<[^>|]+\|([^>]+)>/g, "$1").match(/[A-Za-z0-9][A-Za-z0-9'’.-]*/g) ?? []).length;
}

export function stripMentions(text: string): string {
  return text.replace(/<@[A-Z0-9]+(\|[^>]+)?>/g, " ").replace(/[ \t]+/g, " ").trim();
}

/** Users other than the bot that a message @-mentions. */
export function mentionedUsers(text: string): string[] {
  return [...text.matchAll(/<@([A-Z0-9]+)(?:\|[^>]+)?>/g)].map((m) => m[1]);
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, Math.max(0, n - 1)).trimEnd() + "…";
}

export const DIRECTOR_TO_CONFIRM = "[Director to confirm]";

export function hasConfirmGaps(...texts: string[]): boolean {
  return texts.some((t) => /\[\s*director to confirm/i.test(t));
}

export function isHelpRequest(q: string): boolean {
  return /^\s*(help|menu|commands|examples|what can you do\??|\?)\s*[.!?]*\s*$/i.test(q);
}

/** Short or pronoun-heavy follow-ups that need the thread to make sense as a search query. */
export function isReferential(q: string): boolean {
  const words = q.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  if (words.length <= 6) return true;
  return words.length <= 12 &&
    /\b(it|this|that|one|them|these|those|again|shorter|longer|shorten|expand|add|make|redo|revise|tweak|same|above|previous|instead)\b/i
      .test(q);
}

export type Workflow = "answer" | "grants" | "ads" | "website" | "event";
export const WORKFLOWS: Workflow[] = ["answer", "grants", "ads", "website", "event"];

/** Cheap keyword router. Returns null when nothing clearly matches. */
export function routeWorkflow(q: string): Workflow | null {
  const s = q.toLowerCase();
  if (/\b(google )?ad ?grants?\b|\bads?\b|\brsa\b|responsive search|headlines?\b.*\bdescriptions?\b|\bkeywords?\b|ad copy|ad set/.test(s)) {
    return "ads";
  }
  if (/\bwebsite\b|\bweb ?site\b|\bhomepage\b|\blanding page\b|\bpage copy\b|\bsite copy\b|\b(about|programs?|events?|impact|donate|contact) page\b|update the site|on the site/.test(s)) {
    return "website";
  }
  if (/\bgrants?\b|draft ?zero|\bfunder\b|\bloi\b|letter of inquiry|\bproposal\b|boilerplate|\bein\b|need statement|grant application/.test(s)) {
    return "grants";
  }
  if (/\bevent\b|\bretreat\b|\bworkshop\b|\bconference\b|\bgala\b|\bmeetup\b|\bkirtan (night|darbar)\b|\bsummit\b|\bcamp\b|\bevent idea\b|\bhackathon\b|\bpanel\b/.test(s)) {
    return "event";
  }
  return null;
}

/** Did the user ask about history/past status (the only time Outdated records may surface)? */
export function asksAboutHistory(q: string): boolean {
  return /\b(histor\w*|past|previous(ly)?|former(ly)?|outdated|used to|archiv\w*|discontinued|no longer|old)\b/i.test(q);
}
