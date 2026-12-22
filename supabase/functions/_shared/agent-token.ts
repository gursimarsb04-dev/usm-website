// Signed run token for the usm-mcp server.
//
// usm-agent mints one per run and stores it as the static_bearer credential in the session's vault, so
// Managed Agents sends it to usm-mcp on every tool call. It says who asked (sub), which run the calls
// belong to (rid) and when it stops working (exp). HMAC-SHA256 with AGENT_RUN_TOKEN_SECRET; the
// secret never leaves the Edge Functions.

export interface RunClaims {
  /** Portal profile the agent acts for. */
  sub: string;
  /** agent_runs.id the tool calls are logged against. */
  rid: string;
  /** Expiry, unix seconds. */
  exp: number;
  v: 1;
}

const enc = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error("AGENT_RUN_TOKEN_SECRET must be at least 32 characters");
  return await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signRunToken(claims: Omit<RunClaims, "v">, secret: string): Promise<string> {
  if (!UUID.test(claims.sub) || !UUID.test(claims.rid)) throw new Error("sub and rid must be uuids");
  const body = b64url(enc.encode(JSON.stringify({ ...claims, v: 1 })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)));
  return "usmrt." + body + "." + b64url(sig);
}

/** Returns the claims, or null for anything malformed, forged or expired. Never throws on bad input. */
export async function verifyRunToken(token: string | null | undefined, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<RunClaims | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "usmrt") return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret), fromB64url(parts[2]), enc.encode(parts[1]));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as RunClaims;
    if (c.v !== 1 || !UUID.test(c.sub) || !UUID.test(c.rid) || typeof c.exp !== "number") return null;
    if (c.exp <= nowSeconds) return null;
    return c;
  } catch {
    return null;
  }
}

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}
