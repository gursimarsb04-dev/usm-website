import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { normalizePageContent, sanitizeLeaders, sanitizeSocials, sanitizeUrl } from '@/lib/ssa-page-content';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const { data, error: dbErr } = await leader.sb
    .from('chapter_page_content')
    .select('*')
    .eq('ssa_id', leader.ssa.id)
    .maybeSingle();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(normalizePageContent(data));
}

// Upsert the chapter's landing page fields. RLS (chapter_page_content policies)
// is what stops a leader writing another chapter's row; ssa_id is also forced
// from the session here, never taken from the request body.
export async function PUT(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const rawJoin = str(body.join_url, 500);
  const join_url = rawJoin ? sanitizeUrl(rawJoin) : null;
  if (rawJoin && !join_url) return badRequest('Join link must be a valid URL');

  const row = {
    ssa_id: leader.ssa.id,
    about: str(body.about, 6000),
    leaders: sanitizeLeaders(body.leaders),
    socials: sanitizeSocials(body.socials),
    join_url,
  };
  const { data, error: dbErr } = await leader.sb
    .from('chapter_page_content')
    .upsert(row, { onConflict: 'ssa_id' })
    .select('*')
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(normalizePageContent(data));
}
