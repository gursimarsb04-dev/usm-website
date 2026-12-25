// Tools the Slack bot's model may call: live read-only Google Drive / Sheets, an existing-grant
// check, and (server-side) Anthropic web search. Each client tool result is given the next source
// number so the model can cite it inline like a Second Brain excerpt, and so the thread source memory
// stores exactly what was cited.
import {
  downloadDriveImage,
  type DriveFile,
  formatDriveFiles,
  formatSheetRead,
  googleConfigured,
  listDriveFolder,
  MIME_FILTERS,
  type MimeFilter,
  readDriveDoc,
  readSheet,
  searchDrive,
} from "./google.ts";
import { type ExistingGrant, matchExistingGrant } from "./grant-discovery.ts";
import { type SourceMapEntry, sourceMapFromRows } from "./memory.ts";
import { type Evidence, getMetric, publishedEvidence, queryRecords } from "./evidence.ts";
import { retrieve } from "./retrieval.ts";
import { redactPII } from "./pii.ts";
import { truncate } from "./text.ts";

export const WEB_SEARCH_TOOL = { type: "web_search_20250305", name: "web_search", max_uses: 3 } as const;

/** A spreadsheet directors ask about often (an org_sources row of kind 'sheet', migration 021). */
export interface KnownSheet {
  name: string;
  id: string;
  hint: string | null;
}

export function knownSheetsText(sheets: KnownSheet[]): string {
  if (!sheets.length) return "none configured (search Drive by name instead)";
  return sheets.map((s) => s.name + " (spreadsheet_id " + s.id + (s.hint ? ": " + s.hint : "") + ")").join("; ");
}

/** Drive/Sheets tool definitions. The known-sheet list comes from org_sources at request time. */
export function driveTools(sheets: KnownSheet[]) {
  const knownSheets = knownSheetsText(sheets);
  return [
  {
    name: "search_drive",
    description: "Search USM's Google Drive (files and folders shared with the USM service account, including shared drives). " +
      "Use it to find attendance sheets, event folders, photos, docs. Returns up to 15 results with id, name, type, modified date, parent folder and link. " +
      "Use short distinctive keywords (e.g. \"midwest retreat\", \"13Hacks\", \"Salok M9\"). Known sheets you can read directly with read_sheet: " + knownSheets + ".",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", description: "Keywords to search in file names and contents." },
        mime_type_filter: { type: "string", enum: MIME_FILTERS, description: "Narrow to one type: spreadsheet, doc, folder, image, pdf, slides, or any." },
      },
    },
  },
  {
    name: "list_drive_folder",
    description: "List up to 25 items inside a Google Drive folder (e.g. an event's photo folder). Use mime_type_filter \"image\" to list photos. " +
      "To share a photo, give its Drive link, and put its file id in drive_image_file_id so a preview is attached in Slack.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["folder_id"],
      properties: {
        folder_id: { type: "string" },
        mime_type_filter: { type: "string", enum: MIME_FILTERS },
      },
    },
  },
  {
    name: "read_sheet",
    description: "Read a Google Sheet live. Without range: returns every tab name with its size plus the first 50 rows of the first tab. " +
      "With range (A1 notation, e.g. \"'Spring 2026'!A1:H200\"): reads that range. Rows are labelled with real row numbers and column letters so you can cite them. " +
      "Private contact columns are withheld and PII is redacted. Known sheets: " + knownSheets + ".",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["spreadsheet_id"],
      properties: {
        spreadsheet_id: { type: "string" },
        range: { type: "string", description: "Optional A1 range including the tab name." },
      },
    },
  },
  {
    name: "read_drive_doc",
    description: "Read a Google Doc (or plain-text file) from Drive as plain text, truncated to ~15k characters, PII redacted.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["file_id"],
      properties: { file_id: { type: "string" } },
    },
  },
  ] as const;
}

export const GRANT_CHECK_TOOL = {
  name: "check_existing_grants",
  description: "Check candidate funders / grant programs against USM's existing grant pipeline (public.grants and Second Brain grant records). " +
    "Call this with every funder you are about to recommend; drop any marked ALREADY_IN_PIPELINE.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["names"],
    properties: { names: { type: "array", items: { type: "string" }, description: "Funder and/or grant program names." } },
  },
} as const;

export class ToolContext {
  sources: SourceMapEntry[] = [];
  /** Image files the tools actually returned (only these may be uploaded to Slack). */
  images = new Map<string, DriveFile>();
  calls: { name: string; ok: boolean; ms: number }[] = [];
  /** Raw tool outputs, so a single-shot fallback can still use what was gathered. */
  transcript: string[] = [];
  isDirector = false;
  costCents = 0;
  authorize?: (name: string, input: Record<string, unknown>) => Promise<void>;
  constructor(public nextIndex: number, public existingGrants: ExistingGrant[] = []) {}

  addSource(e: Omit<SourceMapEntry, "index">): number {
    const index = this.nextIndex++;
    this.sources.push({ ...e, url: e.url && redactPII(e.url).count ? null : e.url, title: redactPII(e.title).text, snippet: redactPII(e.snippet).text, index });
    return index;
  }

  noteImages(files: DriveFile[]) {
    for (const f of files) if (f.mimeType?.startsWith("image/")) this.images.set(f.id, f);
  }
}

function asFilter(v: unknown): MimeFilter | null {
  return MIME_FILTERS.includes(v as MimeFilter) ? (v as MimeFilter) : null;
}

/** Runs one client tool. Never throws: errors come back as text with isError so the model can recover. */
export async function executeTool(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<{ content: string; isError: boolean }> {
  const started = Date.now();
  try {
    if (name === "query_records" && !ctx.isDirector) throw new Error("Director access required");
    await ctx.authorize?.(name, input);
    const content = redactPII(await run(name, input, ctx)).text;
    ctx.calls.push({ name, ok: true, ms: Date.now() - started });
    return { content, isError: false };
  } catch (e) {
    ctx.calls.push({ name, ok: false, ms: Date.now() - started });
    console.warn("tool", name, "failed:", (e as Error).message);
    return { content: "Error: " + truncate(redactPII((e as Error).message).text, 400), isError: true };
  }
}

async function run(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  if (name === "query_records" || name === "get_metric" || name === "search_docs") {
    let results: Evidence[];
    if (name === "query_records") {
      const list = await queryRecords(input);
      return [list.notice, numberEvidence(list.results, ctx)].filter(Boolean).join("\n");
    }
    if (name === "get_metric") results = await getMetric(input, ctx.isDirector);
    else {
      const query = String(input.query ?? "").trim();
      if (!query) throw new Error("query is required");
      const [docs, articles] = await Promise.all([
        retrieve(query, "answer", 5).catch(() => null),
        /13\s*hacks/i.test(query) ? publishedEvidence("13Hacks").catch(() => []) : [],
      ]);
      if (!docs && !articles.length) throw new Error("Document search unavailable");
      results = [...articles, ...sourceMapFromRows(docs?.rows ?? [])];
    }
    return numberEvidence(results, ctx);
  }
  if (name === "check_existing_grants") {
    const names = Array.isArray(input.names) ? input.names.map(String).slice(0, 30) : [];
    if (!names.length) return "No names given.";
    return names.map((n) => {
      const m = matchExistingGrant(n, ctx.existingGrants);
      return m ? "ALREADY_IN_PIPELINE: " + n + " (matches \"" + m.funder + (m.title ? " — " + m.title : "") + "\"" + (m.stage ? ", stage " + m.stage : "") + ")" : "NEW: " + n;
    }).join("\n");
  }
  if (!googleConfigured()) throw new Error("Google Drive is not connected (GOOGLE_SERVICE_ACCOUNT_JSON not set)");

  switch (name) {
    case "search_drive": {
      const query = String(input.query ?? "").trim();
      if (!query) throw new Error("query is required");
      const files = await searchDrive(query, asFilter(input.mime_type_filter));
      ctx.noteImages(files);
      const listing = formatDriveFiles(files);
      const n = ctx.addSource({ title: "Google Drive search: \"" + truncate(query, 60) + "\"", url: files[0]?.webViewLink ?? null, snippet: truncate(listing, 700), kind: "drive" });
      return "SOURCE [" + n + "] Google Drive search for \"" + query + "\" (" + files.length + " results)\n" + listing;
    }
    case "list_drive_folder": {
      const id = String(input.folder_id ?? "").trim();
      if (!id) throw new Error("folder_id is required");
      const { folder, files } = await listDriveFolder(id, asFilter(input.mime_type_filter));
      ctx.noteImages(files);
      const listing = formatDriveFiles(files);
      const n = ctx.addSource({ title: "Drive folder: " + (folder?.name ?? id), url: folder?.webViewLink ?? "https://drive.google.com/drive/folders/" + id, snippet: truncate(listing, 700), kind: "drive" });
      return "SOURCE [" + n + "] Drive folder \"" + (folder?.name ?? id) + "\" (" + files.length + " items)\n" + listing;
    }
    case "read_sheet": {
      const id = String(input.spreadsheet_id ?? "").trim();
      if (!id) throw new Error("spreadsheet_id is required");
      const range = typeof input.range === "string" && input.range.trim() ? input.range : null;
      const s = await readSheet(id, range);
      const text = formatSheetRead(s);
      const n = ctx.addSource({ title: "Google Sheet: " + s.title + " / " + s.tab + " (" + s.range + ")", url: s.url, snippet: s.text, kind: "sheet" });
      return "SOURCE [" + n + "] " + text;
    }
    case "read_drive_doc": {
      const id = String(input.file_id ?? "").trim();
      if (!id) throw new Error("file_id is required");
      const d = await readDriveDoc(id);
      const n = ctx.addSource({ title: "Google Doc: " + d.file.name, url: d.file.webViewLink ?? null, snippet: d.text, kind: "doc" });
      return "SOURCE [" + n + "] Google Doc \"" + d.file.name + "\" | link: " + (d.file.webViewLink ?? "") + (d.truncated ? " (truncated)" : "") + "\n\n" + d.text;
    }
    default:
      throw new Error("unknown tool " + name);
  }
}

export function numberEvidence(results: Evidence[], ctx: ToolContext) {
  return results.map(e => {
    const n = ctx.addSource(e);
    return "SOURCE [" + n + "] " + e.title + " | " + (e.trust_level ?? e.kind) + " | " + (e.currency ?? "Unknown") +
      (e.url ? " | " + e.url : "") + "\n" + e.snippet;
  }).join("\n\n") || "No matching evidence. Try broader filters. Do not infer zero.";
}

export { downloadDriveImage };
