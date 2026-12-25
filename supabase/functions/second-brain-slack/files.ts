// #braindump file ingestion: download -> extract text -> PII redaction -> chunk -> Second Brain.
import { adminClient, adminKey, ingestSource, type IngestChunk, type IngestSource, supabaseUrl } from "./brain.ts";
import { describeRedactions, redactPII } from "./pii.ts";
import { downloadSlackFile } from "./slack.ts";
import { chunkText } from "./text.ts";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_CHUNKS = 600; // ~600k characters
const BATCH = 25; // chunks per ingest call (keeps each call's CPU time small)

// deno-lint-ignore no-explicit-any
export type SlackFile = Record<string, any>;

export function fileKind(f: SlackFile): "pdf" | "text" | null {
  const mime = String(f.mimetype ?? "").toLowerCase();
  const type = String(f.filetype ?? "").toLowerCase();
  const name = String(f.name ?? "").toLowerCase();
  if (mime === "application/pdf" || type === "pdf" || name.endsWith(".pdf")) return "pdf";
  if (
    ["text", "markdown", "md", "txt", "post"].includes(type) || mime === "text/plain" || mime === "text/markdown" ||
    mime === "text/x-markdown" || /\.(txt|md|markdown)$/.test(name)
  ) return "text";
  return null;
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("npm:unpdf@3.1.0");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).map((t) => String(t).trim()).filter(Boolean).join("\n\n");
}

export interface FileIngestResult {
  filename: string;
  chunks: number;
  truncated: boolean;
  redactions: string;
}

/** Ingest via the second-brain-ingest function (fresh CPU budget per batch); falls back to in-process ingest. */
async function ingestBatches(source: IngestSource, chunks: IngestChunk[]): Promise<void> {
  const url = supabaseUrl() + "/functions/v1/second-brain-ingest";
  const key = adminKey();
  let useHttp = Boolean(supabaseUrl() && key);
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = chunks.slice(i, i + BATCH);
    const mode = i === 0 ? "replace" : "append";
    if (useHttp) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { Authorization: "Bearer " + key, apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({ source, chunks: batch, mode }),
        });
        if (res.ok) continue;
        const detail = await res.text().catch(() => "");
        console.warn("second-brain-ingest HTTP", res.status, detail.slice(0, 200), "- falling back to in-process ingest");
        if (res.status !== 401 && res.status !== 403 && res.status !== 404) throw new Error("ingest failed: HTTP " + res.status);
      } catch (e) {
        if ((e as Error).message.startsWith("ingest failed")) throw e;
        console.warn("second-brain-ingest unreachable:", (e as Error).message);
      }
      useHttp = false;
    }
    await ingestSource(adminClient(), source, batch, { mode });
  }
}

export async function ingestSlackFile(f: SlackFile, ctx: {
  teamId: string | undefined;
  channel: string;
  ts: string;
  user: string | null;
  permalink: string;
}): Promise<FileIngestResult> {
  const filename = redactPII(String(f.name ?? f.title ?? "file")).text;
  const kind = fileKind(f);
  if (!kind) throw new Error("unsupported file type (send .txt, .md or .pdf)");
  if (Number(f.size ?? 0) > MAX_FILE_BYTES) throw new Error("file is larger than 15 MB");
  const url = f.url_private_download ?? f.url_private;
  if (!url) throw new Error("Slack did not provide a download URL");

  const bytes = await downloadSlackFile(url, MAX_FILE_BYTES);
  const raw = kind === "pdf" ? await extractPdfText(bytes) : new TextDecoder().decode(bytes);
  if (!raw.trim()) throw new Error(kind === "pdf" ? "no extractable text (scanned PDFs are not supported yet)" : "file is empty");

  const redaction = redactPII(raw);
  let parts = chunkText(redaction.text, 1000);
  const truncated = parts.length > MAX_CHUNKS;
  if (truncated) parts = parts.slice(0, MAX_CHUNKS);

  const capturedAt = new Date(Number(ctx.ts) * 1000).toISOString();
  const source: IngestSource = {
    source_type: "slack",
    external_id: (ctx.teamId ? ctx.teamId + ":" : "") + ctx.channel + ":" + ctx.ts + ":file:" + (f.id ?? filename),
    title: "Braindump file: " + filename,
    source_url: ctx.permalink,
    trust_level: "braindump",
    currency: "Current",
    author: ctx.user,
    captured_at: capturedAt,
    year: Number(capturedAt.slice(0, 4)),
    metadata: { filename, filetype: f.filetype ?? null, redactions: redaction.kinds },
  };
  const chunks: IngestChunk[] = parts.map((p, i) => ({
    content: p,
    chunk_index: i,
    heading: i === 0 ? filename + " (unverified braindump file)" : null,
  }));
  await ingestBatches(source, chunks);
  return { filename, chunks: chunks.length, truncated, redactions: describeRedactions(redaction) };
}
