// POST /api/revalidate: refresh cached pages right after a content edit in
// Supabase (events, blog_posts, announcements), instead of waiting up to the
// pages' 60-second revalidate window.
//
// Auth: `Authorization: Bearer <REVALIDATE_SECRET>` (same pattern as
// /api/ai/webhook). Returns 503 when REVALIDATE_SECRET isn't set, so the route
// is off by default.
//
// Body (optional JSON): { "paths": ["/news/some-slug", "/events"] }
// With no body, the pages that read DB content are refreshed.
import { timingSafeEqual } from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const DEFAULT_PATHS = ['/', '/events', '/events/archive', '/news', '/news/[slug]'];

function authorized(req: Request, secret: string): boolean {
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'Revalidation is not configured.' }, { status: 503 });
  }
  if (!authorized(req, secret)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  let paths = DEFAULT_PATHS;
  try {
    const body = await req.json();
    if (Array.isArray(body?.paths) && body.paths.length) {
      paths = body.paths
        .filter((p: unknown): p is string => typeof p === 'string' && p.startsWith('/') && p.length < 300)
        .slice(0, 50);
    }
  } catch {
    // No body or not JSON: use the defaults.
  }
  if (!paths.length) {
    return NextResponse.json({ error: 'No valid paths (each must start with "/").' }, { status: 400 });
  }

  for (const p of paths) {
    // Dynamic route patterns like /news/[slug] refresh every page of that route.
    revalidatePath(p, p.includes('[') ? 'page' : undefined);
  }
  return NextResponse.json({ revalidated: paths, now: Date.now() });
}
