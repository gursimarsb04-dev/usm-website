// Read-only Google Drive + Google Sheets access for the Slack bot, with no third-party dependencies.
//
// Auth: a Google Cloud service account (GOOGLE_SERVICE_ACCOUNT_JSON). We sign a short-lived RS256 JWT
// with Web Crypto and exchange it for an OAuth2 access token (drive.readonly + spreadsheets.readonly),
// cached in memory until ~60s before expiry. If the secret is missing, googleConfigured() is false and
// the bot simply runs without the Drive/Sheets tools: Notion (Second Brain) search is unaffected.
//
// Everything returned to the model passes through redactPII, and sheet columns whose header looks like
// private contact data (email, phone, address, birth date, emergency contact...) are dropped entirely.
import { redactPII } from "./pii.ts";
import { truncate } from "./text.ts";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
];

/** Spreadsheets directors ask about most. Contents are always read live, never hardcoded. */
export const KNOWN_SHEETS = [
  { name: "USM Events", id: "1YkbGvXgZgXTT9OwzU9jsypGNlW6WtOfayVjy0e2LNLA", hint: "event list, dates, attendance / student counts per event" },
  { name: "SSA NETWORK YoY", id: "1-88uoz4DSnSozwQzTXimEx4yexeoL8VZALJP7Rng3EQ", hint: "campus SSA network, year-over-year chapter and member counts" },
];

const FETCH_TIMEOUT_MS = 12_000;

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri: string;
}

export function parseServiceAccount(raw: string | undefined | null): ServiceAccount | null {
  if (!raw || !raw.trim()) return null;
  try {
    // deno-lint-ignore no-explicit-any
    const j: any = JSON.parse(raw);
    if (typeof j.client_email !== "string" || typeof j.private_key !== "string") return null;
    return {
      client_email: j.client_email,
      // Secrets pasted through some dashboards keep "\n" escaped.
      private_key: j.private_key.replace(/\\n/g, "\n"),
      token_uri: typeof j.token_uri === "string" && j.token_uri ? j.token_uri : "https://oauth2.googleapis.com/token",
    };
  } catch {
    return null;
  }
}

export function serviceAccount(): ServiceAccount | null {
  return parseServiceAccount(Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON"));
}

export function googleConfigured(): boolean {
  return serviceAccount() !== null;
}

// ───────────────────────────── JWT (RS256 via Web Crypto) ─────────────────────────────

export function base64url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const b64 = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Signed assertion for the OAuth2 JWT-bearer grant. `nowSec` is injectable for tests. */
export async function buildServiceAccountJwt(sa: ServiceAccount, scopes: string[], nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = { alg: "RS256", typ: "JWT" };
  const claims = { iss: sa.client_email, scope: scopes.join(" "), aud: sa.token_uri, iat: nowSec, exp: nowSec + 3600 };
  const signingInput = base64url(JSON.stringify(header)) + "." + base64url(JSON.stringify(claims));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  return signingInput + "." + base64url(new Uint8Array(sig));
}

let cachedToken: { token: string; expiresAt: number } | null = null;

/** For tests. */
export function resetTokenCache() {
  cachedToken = null;
}

export async function getAccessToken(fetchImpl: typeof fetch = fetch): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) return cachedToken.token;
  const sa = serviceAccount();
  if (!sa) throw new GoogleError("GOOGLE_SERVICE_ACCOUNT_JSON is not configured");
  const assertion = await buildServiceAccountJwt(sa, GOOGLE_SCOPES);
  const res = await fetchImpl(sa.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  // deno-lint-ignore no-explicit-any
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.access_token !== "string") {
    throw new GoogleError("Google token exchange failed: HTTP " + res.status + " " + (data.error_description ?? data.error ?? ""));
  }
  cachedToken = { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000 };
  return cachedToken.token;
}

export class GoogleError extends Error {}

// deno-lint-ignore no-explicit-any
async function gget(url: string, accept: "json" | "text" | "bytes" = "json"): Promise<any> {
  const token = await getAccessToken();
  const res = await fetch(url, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 300);
    try {
      msg = JSON.parse(body)?.error?.message ?? msg;
    } catch { /* keep raw */ }
    if (res.status === 404) throw new GoogleError("not found, or not shared with the USM service account (" + msg + ")");
    if (res.status === 403) throw new GoogleError("access denied: share it with the USM service account as Viewer (" + msg + ")");
    throw new GoogleError("Google API HTTP " + res.status + ": " + msg);
  }
  if (accept === "text") return await res.text();
  if (accept === "bytes") return new Uint8Array(await res.arrayBuffer());
  return await res.json();
}

// ───────────────────────────── Drive ─────────────────────────────

export type MimeFilter = "any" | "spreadsheet" | "doc" | "folder" | "image" | "pdf" | "slides";
export const MIME_FILTERS: MimeFilter[] = ["any", "spreadsheet", "doc", "folder", "image", "pdf", "slides"];

export function mimeClause(f: MimeFilter | undefined | null): string {
  switch (f) {
    case "spreadsheet":
      return "mimeType = 'application/vnd.google-apps.spreadsheet'";
    case "doc":
      return "mimeType = 'application/vnd.google-apps.document'";
    case "folder":
      return "mimeType = 'application/vnd.google-apps.folder'";
    case "image":
      return "mimeType contains 'image/'";
    case "pdf":
      return "mimeType = 'application/pdf'";
    case "slides":
      return "mimeType = 'application/vnd.google-apps.presentation'";
    default:
      return "";
  }
}

export function escapeDriveString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const STOP = new Set(["the", "and", "for", "from", "with", "how", "many", "much", "what", "were", "was", "did", "does", "give", "me", "a", "an", "of", "at", "in", "on", "to", "our", "usm", "random", "picture", "photo", "photos", "pictures", "students", "student", "find", "show", "any", "is", "are", "who", "which", "file", "files", "folder", "sheet", "doc"]);

/** Search terms from a natural-language query: distinctive words first, at most 4. */
export function queryTerms(query: string): string[] {
  const words = query.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 4);
}

/** Drive `q` for a query: every term must appear (name or full text), optionally narrowed by type. */
export function buildDriveQuery(query: string, filter?: MimeFilter | null, mode: "all" | "any_name" = "all"): string {
  const terms = queryTerms(query);
  const parts: string[] = ["trashed = false"];
  if (terms.length) {
    if (mode === "all") parts.push(...terms.map((t) => "fullText contains '" + escapeDriveString(t) + "'"));
    else parts.push("(" + terms.map((t) => "name contains '" + escapeDriveString(t) + "'").join(" or ") + ")");
  }
  const m = mimeClause(filter);
  if (m) parts.push(m);
  return parts.join(" and ");
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
  size?: string;
  parentName?: string;
}

const FILE_FIELDS = "id,name,mimeType,modifiedTime,webViewLink,parents,size";
const COMMON = "supportsAllDrives=true&includeItemsFromAllDrives=true";

async function listFiles(q: string, pageSize: number, orderBy?: string): Promise<DriveFile[]> {
  const url = "https://www.googleapis.com/drive/v3/files?" + COMMON + "&corpora=allDrives&pageSize=" + pageSize +
    "&fields=" + encodeURIComponent("files(" + FILE_FIELDS + ")") + "&q=" + encodeURIComponent(q) +
    (orderBy ? "&orderBy=" + encodeURIComponent(orderBy) : "");
  const data = await gget(url);
  return (data.files ?? []) as DriveFile[];
}

async function attachParentNames(files: DriveFile[]): Promise<DriveFile[]> {
  const ids = [...new Set(files.map((f) => f.parents?.[0]).filter(Boolean) as string[])].slice(0, 8);
  const names = new Map<string, string>();
  await Promise.all(ids.map(async (id) => {
    try {
      const p = await gget("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "?supportsAllDrives=true&fields=name");
      if (p?.name) names.set(id, String(p.name));
    } catch { /* parent not visible: fine */ }
  }));
  return files.map((f) => ({ ...f, parentName: f.parents?.[0] ? names.get(f.parents[0]) : undefined }));
}

export async function searchDrive(query: string, filter?: MimeFilter | null): Promise<DriveFile[]> {
  let files = await listFiles(buildDriveQuery(query, filter, "all"), 15);
  if (!files.length && queryTerms(query).length > 1) files = await listFiles(buildDriveQuery(query, filter, "any_name"), 15);
  return await attachParentNames(files.slice(0, 15));
}

export async function listDriveFolder(folderId: string, filter?: MimeFilter | null): Promise<{ folder: DriveFile | null; files: DriveFile[] }> {
  const clean = folderId.replace(/[^A-Za-z0-9_-]/g, "");
  const q = "'" + clean + "' in parents and trashed = false" + (mimeClause(filter) ? " and " + mimeClause(filter) : "");
  const [folder, files] = await Promise.all([
    gget("https://www.googleapis.com/drive/v3/files/" + clean + "?supportsAllDrives=true&fields=" + encodeURIComponent(FILE_FIELDS)).catch(() => null),
    listFiles(q, 25, "folder,modifiedTime desc"),
  ]);
  return { folder: folder as DriveFile | null, files: files.slice(0, 25) };
}

export async function getDriveFile(fileId: string): Promise<DriveFile> {
  const clean = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  return await gget("https://www.googleapis.com/drive/v3/files/" + clean + "?supportsAllDrives=true&fields=" + encodeURIComponent(FILE_FIELDS)) as DriveFile;
}

/** Google Docs export as plain text; plain-text files are downloaded as-is. */
export async function readDriveDoc(fileId: string, maxChars = 15_000): Promise<{ file: DriveFile; text: string; truncated: boolean }> {
  const file = await getDriveFile(fileId);
  let text: string;
  if (file.mimeType === "application/vnd.google-apps.document") {
    text = await gget("https://www.googleapis.com/drive/v3/files/" + file.id + "/export?mimeType=text/plain", "text");
  } else if (file.mimeType.startsWith("text/") || file.mimeType === "application/json") {
    text = await gget("https://www.googleapis.com/drive/v3/files/" + file.id + "?alt=media&supportsAllDrives=true", "text");
  } else if (file.mimeType === "application/vnd.google-apps.spreadsheet") {
    throw new GoogleError("this is a Google Sheet: use read_sheet with spreadsheet_id " + file.id);
  } else {
    throw new GoogleError("cannot read " + file.mimeType + " as text; share the link instead: " + (file.webViewLink ?? ""));
  }
  const clean = redactPII(text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()).text;
  return { file, text: truncate(clean, maxChars), truncated: clean.length > maxChars };
}

/** Image bytes for a Slack preview upload (images only, size-capped). */
export async function downloadDriveImage(fileId: string, maxBytes = 8_000_000): Promise<{ file: DriveFile; bytes: Uint8Array }> {
  const file = await getDriveFile(fileId);
  if (!file.mimeType.startsWith("image/")) throw new GoogleError("not an image");
  if (file.size && Number(file.size) > maxBytes) throw new GoogleError("image too large to preview");
  const bytes = await gget("https://www.googleapis.com/drive/v3/files/" + file.id + "?alt=media&supportsAllDrives=true", "bytes") as Uint8Array;
  if (bytes.byteLength > maxBytes) throw new GoogleError("image too large to preview");
  return { file, bytes };
}

export function kindLabel(mime: string): string {
  if (mime === "application/vnd.google-apps.folder") return "folder";
  if (mime === "application/vnd.google-apps.spreadsheet") return "sheet";
  if (mime === "application/vnd.google-apps.document") return "doc";
  if (mime === "application/vnd.google-apps.presentation") return "slides";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return mime.split("/").pop() ?? mime;
}

/** Compact listing for the model. File names are PII-redacted too (some uploads are named after people). */
export function formatDriveFiles(files: DriveFile[]): string {
  if (!files.length) return "(no files found)";
  return files.map((f, i) =>
    (i + 1) + ". " + redactPII(f.name).text + " [" + kindLabel(f.mimeType) + "]" +
    " | id: " + f.id +
    (f.modifiedTime ? " | modified: " + f.modifiedTime.slice(0, 10) : "") +
    (f.parentName ? " | in folder: " + redactPII(f.parentName).text : "") +
    (f.webViewLink ? " | link: " + f.webViewLink : "")
  ).join("\n");
}

// ───────────────────────────── Sheets ─────────────────────────────

/** Header names whose whole column is private contact data and never leaves the tool. */
const PRIVATE_HEADER = /e-?mail|phone|cell|mobile|whats ?app|address|street|zip|postal|birth|dob|\bage\b|ssn|social security|emergency|guardian|parent|instagram|snapchat|linkedin|venmo|zelle|password|allerg|medical|dietary/i;

export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** First row and column of an A1 range such as "'Spring 2026'!B5:F40" (defaults to A1). */
export function parseA1Start(range: string): { tab: string | null; row: number; col: number } {
  const bang = range.lastIndexOf("!");
  const tab = bang >= 0 ? range.slice(0, bang).replace(/^'(.*)'$/, "$1").replace(/''/g, "'") : null;
  const cells = bang >= 0 ? range.slice(bang + 1) : range;
  const m = cells.match(/^([A-Za-z]+)?(\d+)?/);
  return { tab, col: m?.[1] ? columnIndex(m[1]) : 0, row: m?.[2] ? Number(m[2]) : 1 };
}

export function quoteTab(tab: string): string {
  return "'" + tab.replace(/'/g, "''") + "'";
}

export interface SheetFormatOptions {
  startRow?: number;
  startCol?: number;
  /** Treat the first row as headers (used for private-column detection). Default true when startRow is 1. */
  headerRow?: boolean;
  maxRows?: number;
  maxChars?: number;
}

/**
 * Pipe-separated rows labelled with their real sheet row numbers and column letters, so answers can
 * cite "tab X, row 14, column D". Private contact columns are dropped; every cell is PII-redacted.
 */
export function formatSheetValues(values: unknown[][], opts: SheetFormatOptions = {}): { text: string; rows: number; droppedColumns: string[]; truncated: boolean; redactions: number } {
  const startRow = opts.startRow ?? 1;
  const startCol = opts.startCol ?? 0;
  const maxRows = opts.maxRows ?? 200;
  const maxChars = opts.maxChars ?? 14_000;
  const header = (opts.headerRow ?? startRow === 1) ? (values[0] ?? []).map((c) => String(c ?? "")) : [];
  const width = Math.max(0, ...values.map((r) => r.length));
  const keep: number[] = [];
  const dropped: string[] = [];
  for (let c = 0; c < width; c++) {
    const h = header[c] ?? "";
    if (h && PRIVATE_HEADER.test(h)) dropped.push(columnLetter(startCol + c) + " (" + h + ")");
    else keep.push(c);
  }
  let redactions = 0;
  const lines: string[] = ["row | " + keep.map((c) => columnLetter(startCol + c)).join(" | ")];
  let text = lines[0];
  let rows = 0;
  let truncated = false;
  for (let r = 0; r < values.length; r++) {
    const row = values[r] ?? [];
    if (rows >= maxRows) {
      truncated = true;
      break;
    }
    const cells = keep.map((c) => {
      const raw = String(row[c] ?? "").replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/").trim();
      const red = redactPII(raw);
      redactions += red.count;
      return truncate(red.text, 120);
    });
    if (cells.every((x) => !x)) continue;
    const line = (startRow + r) + " | " + cells.join(" | ");
    if (text.length + line.length + 1 > maxChars) {
      truncated = true;
      break;
    }
    text += "\n" + line;
    rows++;
  }
  return { text, rows, droppedColumns: dropped, truncated, redactions };
}

export interface SheetTab {
  title: string;
  sheetId: number;
  rowCount: number;
  columnCount: number;
}

export interface SheetRead {
  spreadsheetId: string;
  title: string;
  url: string;
  tabs: SheetTab[];
  tab: string;
  range: string;
  text: string;
  rows: number;
  droppedColumns: string[];
  truncated: boolean;
}

export function sheetUrl(id: string, gid?: number): string {
  return "https://docs.google.com/spreadsheets/d/" + id + "/edit" + (gid !== undefined ? "#gid=" + gid : "");
}

export async function readSheet(spreadsheetId: string, range?: string | null): Promise<SheetRead> {
  const id = spreadsheetId.replace(/[^A-Za-z0-9_-]/g, "");
  const meta = await gget(
    "https://sheets.googleapis.com/v4/spreadsheets/" + id + "?fields=" +
      encodeURIComponent("properties.title,sheets.properties(title,sheetId,gridProperties(rowCount,columnCount))"),
  );
  // deno-lint-ignore no-explicit-any
  const tabs: SheetTab[] = (meta.sheets ?? []).map((s: any) => ({
    title: String(s.properties?.title ?? ""),
    sheetId: Number(s.properties?.sheetId ?? 0),
    rowCount: Number(s.properties?.gridProperties?.rowCount ?? 0),
    columnCount: Number(s.properties?.gridProperties?.columnCount ?? 0),
  }));
  const title = String(meta.properties?.title ?? "Untitled spreadsheet");
  const want = range && range.trim() ? range.trim() : (tabs[0] ? quoteTab(tabs[0].title) + "!A1:ZZ50" : "A1:ZZ50");
  const data = await gget(
    "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(want) +
      "?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS",
  );
  const actual = String(data.range ?? want);
  const start = parseA1Start(actual);
  const tabName = start.tab ?? tabs[0]?.title ?? "";
  const tab = tabs.find((t) => t.title === tabName);
  const values = (data.values ?? []) as unknown[][];
  const f = formatSheetValues(values, { startRow: start.row, startCol: start.col, maxRows: range ? 400 : 50 });
  return { spreadsheetId: id, title, url: sheetUrl(id, tab?.sheetId), tabs, tab: tabName, range: actual, ...f };
}

export function formatSheetRead(s: SheetRead): string {
  const tabs = s.tabs.map((t) => "• " + t.title + " (" + t.rowCount + " rows × " + t.columnCount + " cols)").join("\n");
  return [
    "Spreadsheet: " + s.title + " | id: " + s.spreadsheetId + " | link: " + s.url,
    "Tabs:\n" + (tabs || "(none)"),
    "Range read: " + s.range + " (tab \"" + s.tab + "\")" + (s.truncated ? " — TRUNCATED, read a narrower range for more" : ""),
    s.droppedColumns.length ? "Private columns withheld: " + s.droppedColumns.join(", ") : "",
    s.rows ? s.text : "(range is empty)",
  ].filter(Boolean).join("\n");
}
