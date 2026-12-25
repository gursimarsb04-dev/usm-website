// The portal and Slack use the same evidence, citation and model pipeline.
// Only the Slack handler stages changes, posts cards or uploads previews.
import { asksAbout13HacksAttendance, attendanceConflict } from "./evidence.ts";
import { googleConfigured } from "./google.ts";
import { dedupeExisting, formatExistingGrants, grantsFromRows, loadExistingGrants } from "./grant-discovery.ts";
import { chooseModel, generateCard, primeLookup, type Tier } from "./llm.ts";
import {
  checkFigures,
  citationMap,
  formatThreadMemory,
  isCitationFollowUp,
  maxIndex,
  offsetRows,
  type PriorReply,
  requiresDirector,
  resolveCitations,
  sourceMapFromRows,
  sourcesFromMap,
  threadSources,
} from "./memory.ts";
import { redactPII } from "./pii.ts";
import { formatContext, retrieve } from "./retrieval.ts";
import type { HistoryMessage } from "./slack.ts";
import { loadKnownSheets, loadWebsiteCopy } from "./store.ts";
import { type Workflow } from "./text.ts";
import { executeTool, ToolContext } from "./tools.ts";

export async function answerQuestion(args: {
  history: HistoryMessage[];
  priorReplies: PriorReply[];
  question: string;
  pageContext?: string;
  searchQuery: string;
  workflow: Workflow;
  userId: string | null;
  discovery?: boolean;
  ctx?: ToolContext;
  /** Highest model tier this request may use (evaluation runs, budget caps). */
  maxTier?: Tier | null;
}) {
  const { question, searchQuery, priorReplies, workflow, discovery = false } = args;
  const ctx = args.ctx ?? new ToolContext(1);
  const saved = threadSources(priorReplies);
  const prior = saved.filter((e) => ctx.isDirector || !requiresDirector(e));
  ctx.nextIndex = maxIndex(saved) + 1;
  const drive = googleConfigured();
  const memory = priorReplies.length ? [{ ...priorReplies[0], sources: prior }] : [];
  const resolved = isCitationFollowUp(question) && resolveCitations(question, memory).length > 0;
  if (!resolved && !discovery && workflow !== "website") await primeLookup(searchQuery, ctx, drive);

  // Always cross-check this event against both independently maintained sources.
  if (!resolved && asksAbout13HacksAttendance(searchQuery)) {
    if (ctx.isDirector) {
      ctx.transcript.push(
        (await executeTool("query_records", { dataset: "assets", operation: "list", search: "13Hacks" }, ctx)).content,
      );
    }
    ctx.transcript.push((await executeTool("search_docs", { query: "13Hacks" }, ctx)).content);
  }

  const [retrieval, websiteCopy, pipelineGrants, knownSheets, route] = await Promise.all([
    (async () => {
      try {
        await ctx.authorize?.("search_docs", { query: searchQuery });
        return await retrieve(searchQuery, workflow);
      } catch {
        // The embedding runtime is independent of records, metrics and Drive.
        return { rows: [], historical: false };
      }
    })(),
    workflow === "website" ? loadWebsiteCopy() : "",
    discovery ? loadExistingGrants() : [],
    drive ? loadKnownSheets() : [],
    chooseModel(question, discovery ? "grants" : workflow, { maxTier: args.maxTier, ctx }),
  ]);
  console.log("model route:", route.tier, route.model, "by", route.by, "-", route.reason);
  const rows = offsetRows(retrieval.rows, ctx.nextIndex - 1);
  const newEntries = sourceMapFromRows(rows);
  ctx.nextIndex += rows.length;
  if (discovery) ctx.existingGrants = dedupeExisting([...pipelineGrants, ...grantsFromRows(rows)]);
  const gen = await generateCard({
    history: args.history.map((h) => ({ ...h, content: redactPII(h.content).text })),
    question,
    pageContext: args.pageContext,
    userId: args.userId,
    contextText: formatContext(rows),
    websiteCopy: redactPII(websiteCopy).text,
    workflowHint: workflow,
    historical: retrieval.historical,
    threadMemory: formatThreadMemory(memory, question),
    existingGrants: discovery ? formatExistingGrants(ctx.existingGrants) : undefined,
    tools: { drive, web: discovery, grantCheck: discovery, knownSheets, ctx },
    model: route.model,
  });
  const raw = gen.card;
  for (const w of gen.webSources.slice(0, 8)) {
    raw.sources_used.push(ctx.addSource({ title: w.title, url: w.url, snippet: "", kind: "web" }));
  }
  const all = [...prior, ...newEntries, ...ctx.sources];
  const conflict = attendanceConflict(searchQuery, ctx.sources);
  if (conflict && raw.workflow !== "website") {
    raw.workflow = "answer";
    raw.title = "13Hacks attendance";
    raw.body = conflict.body;
    raw.sources_used = conflict.ids;
    raw.needs_director_confirmation = true;
  }
  if (raw.workflow === "answer") {
    const checked = checkFigures(raw.body, all);
    if (checked !== raw.body) {
      raw.needs_director_confirmation = true;
      raw.body = checked;
    }
  }
  const cited = citationMap(all, raw.body, raw.sources_used);
  for (const entry of cited) {
    if (!entry.coverageNote) continue;
    if (!raw.body.includes(entry.coverageNote)) raw.body += "\n\n" + entry.coverageNote + " [" + entry.index + "]";
    raw.needs_director_confirmation = true;
  }
  const sources = sourcesFromMap(cited, cited.map((e) => e.index), 0);
  // Keep recent citations through intervening questions, even ones with no citations.
  const ids = new Set(cited.map((e) => e.index));
  const sourceMap = [...prior.filter((e) => !ids.has(e.index)).sort((a, b) => a.index - b.index).slice(-24), ...cited];
  return { raw, sources, sourceMap, ctx, route };
}
