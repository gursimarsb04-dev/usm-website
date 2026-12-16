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

// Chapter-owned fields publish immediately, are logged in content_changes, and
// can be reverted by a director from Review. Confirming leaders sets leaders_confirmed.
export async function PUT(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const rawJoin = str(body.join_url, 500);
  const join_url = rawJoin ? sanitizeUrl(rawJoin) : null;
  if (rawJoin && !join_url) return badRequest('Join link must be a valid URL');

  const leaders = sanitizeLeaders(body.leaders);
  const socials = sanitizeSocials(body.socials);
  const about = str(body.about, 6000);

  const { data: beforeRow } = await leader.sb
    .from('chapter_page_content')
    .select('*')
    .eq('ssa_id', leader.ssa.id)
    .maybeSingle();

  const row = {
    ssa_id: leader.ssa.id,
    about,
    leaders,
    socials,
    join_url,
  };
  const { data, error: dbErr } = await leader.sb
    .from('chapter_page_content')
    .upsert(row, { onConflict: 'ssa_id' })
    .select('*')
    .single();
  if (dbErr) return badRequest(dbErr.message);

  // If the leader added names, mark them confirmed for public display.
  if (leaders.length > 0) {
    await leader.sb.from('ssas').update({ leaders_confirmed: true }).eq('id', leader.ssa.id);
  }

  const fields: Array<{ field: string; before: unknown; after: unknown }> = [
    { field: 'about', before: beforeRow?.about ?? null, after: about || null },
    { field: 'join_url', before: beforeRow?.join_url ?? null, after: join_url },
    { field: 'socials', before: beforeRow?.socials ?? {}, after: socials },
    { field: 'leaders', before: beforeRow?.leaders ?? [], after: leaders },
  ];

  const logs = fields
    .filter((f) => JSON.stringify(f.before) !== JSON.stringify(f.after))
    .map((f) => ({
      table_name: 'chapter_page_content',
      row_id: data.id,
      field_name: f.field,
      before_json: f.before,
      after_json: f.after,
      changed_by: leader.userId,
      source: 'human',
      actor_kind: 'human',
      status: 'applied',
      approved: true,
      approved_by: leader.userId,
      approved_at: new Date().toISOString(),
      applied_at: new Date().toISOString(),
      requested_by_role: 'ssa_leader',
      ssa_id: leader.ssa.id,
      notes: 'Chapter page published by leader',
    }));

  if (logs.length) {
    await leader.sb.from('content_changes').insert(logs);
  }

  return NextResponse.json(normalizePageContent(data));
}
