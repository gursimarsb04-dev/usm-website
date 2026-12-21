// POST /api/revalidate: refresh the DB-driven pages right after a content edit
// instead of waiting for their 60-second ISR window.
//
//   curl -X POST https://unitedsikhmovement.org/api/revalidate \
//     -H "Authorization: Bearer $REVALIDATE_SECRET" \
//     -H "Content-Type: application/json" \
//     -d '{"paths": ["/news/what-is-langar"]}'
//
// /about is accepted too (its timeline, four S's and mission live in site_sections).
// With no body it refreshes /, /events, /events/archive, /news and every
// /news/<slug>. Returns 503 while REVALIDATE_SECRET is unset, 401 on a wrong
// secret. Only site paths are accepted; nothing here reads or writes data.
// Cached CMS reads (tag CMS_TAG) are always cleared.
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { CMS_TAG } from '@/lib/cms';

export const dynamic = 'force-dynamic';

const DEFAULT_PATHS = ['/', '/events', '/events/archive', '/news'];
const ALLOWED = /^\/(about|events(\/archive)?|news(\/[a-z0-9-]+)?)?$/;

function secretMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: 'Revalidation is not configured.' }, { status: 503 });
  }
  const auth = req.headers.get('authorization') ?? '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : req.headers.get('x-revalidate-secret') ?? '';
  if (!given || !secretMatches(given, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let paths: string[] = DEFAULT_PATHS;
  const text = await req.text();
  if (text.trim()) {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: 'Body must be JSON: {"paths": ["/news/<slug>"]}' }, { status: 400 });
    }
    const requested = (body as { paths?: unknown })?.paths;
    if (!Array.isArray(requested) || requested.length === 0 || requested.length > 50) {
      return NextResponse.json({ error: 'paths must be a non-empty array (max 50).' }, { status: 400 });
    }
    const bad = requested.filter((p) => typeof p !== 'string' || !ALLOWED.test(p));
    if (bad.length) {
      return NextResponse.json({ error: 'Only /, /about, /events, /events/archive and /news paths are allowed.', bad }, { status: 400 });
    }
    paths = requested as string[];
  }

  // Drop cached CMS responses first, then the pages built from them.
  revalidateTag(CMS_TAG);
  for (const p of paths) revalidatePath(p);
  // The default refresh also covers every post page.
  if (paths === DEFAULT_PATHS) revalidatePath('/news/[slug]', 'page');

  return NextResponse.json({ revalidated: paths, at: new Date().toISOString() });
}
