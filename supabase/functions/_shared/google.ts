// Google service-account client shared by Edge Functions (Slack bot, usm-metrics). No third-party deps.
//
// Auth: a Google Cloud service account (GOOGLE_SERVICE_ACCOUNT_JSON). We sign a short-lived RS256 JWT
// with Web Crypto and exchange it for an OAuth2 access token (drive.readonly + spreadsheets.readonly),
// cached in memory until ~60s before expiry.
//
// This module returns raw values. Anything that reaches Slack or a model must go through the caller's
// PII handling (second-brain-slack/google.ts formats and redacts; usm-metrics never echoes cell values).

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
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
export async function gget(url: string, accept: "json" | "text" | "bytes" = "json"): Promise<any> {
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

// ───────────────────────────── A1 helpers ─────────────────────────────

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

export interface SheetTab {
  title: string;
  sheetId: number;
  rowCount: number;
  columnCount: number;
}

export interface SheetMeta {
  spreadsheetId: string;
  title: string;
  tabs: SheetTab[];
}

export function cleanSpreadsheetId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "");
}

export async function readSheetMeta(spreadsheetId: string): Promise<SheetMeta> {
  const id = cleanSpreadsheetId(spreadsheetId);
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
  return { spreadsheetId: id, title: String(meta.properties?.title ?? "Untitled spreadsheet"), tabs };
}

/** Raw formatted values for a range, with the real start row/col of the first value. */
export async function readSheetValues(spreadsheetId: string, range: string): Promise<{ range: string; startRow: number; startCol: number; values: string[][] }> {
  const id = cleanSpreadsheetId(spreadsheetId);
  const data = await gget(
    "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(range) +
      "?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS",
  );
  const actual = String(data.range ?? range);
  const start = parseA1Start(actual);
  const values = ((data.values ?? []) as unknown[][]).map((r) => r.map((c) => (c == null ? "" : String(c))));
  return { range: actual, startRow: start.row, startCol: start.col, values };
}
