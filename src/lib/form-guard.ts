// Shared spam protection for public form routes: a honeypot field plus a
// best-effort, per-instance IP rate limit (same approach as /api/newsletter).
// Serverless instances don't share memory, so the limit is a speed bump, not a
// wall; the honeypot catches naive bots.

const buckets = new Map<string, { count: number; resetAt: number }>();

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** True once `ip` has made more than `max` calls to `key` inside `windowMs`. */
export function rateLimited(key: string, ip: string, max = 6, windowMs = 60_000): boolean {
  const id = `${key}:${ip}`;
  const now = Date.now();
  const b = buckets.get(id);
  if (!b || now >= b.resetAt) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 4000) {
      Array.from(buckets.entries()).forEach(([k, v]) => {
        if (now >= v.resetAt) buckets.delete(k);
      });
    }
    return false;
  }
  b.count += 1;
  return b.count > max;
}

/** A filled honeypot means a bot. Callers answer with a fake success. */
export function isBot(body: Record<string, unknown>): boolean {
  return typeof body.website === 'string' && body.website.trim() !== '';
}

/** Trimmed string, capped at `max` characters; empty becomes null. */
export function field(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, max);
  return s || null;
}

export function validEmail(v: string | null): v is string {
  return !!v && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
