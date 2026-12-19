import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { getChapterPageContent } from '@/lib/ssa-page-content-server';
import { parseChangeRequest } from '@/lib/ssa-ai';
import { getProfile } from '@/lib/auth';
import { isDirector } from '@/lib/roles';

export const dynamic = 'force-dynamic';

const TABLE = 'chapter_page_content';

export async function GET() {
  const profile = await getProfile();
  const director = isDirector(profile?.role);

  const { leader, error } = await requireLeader();
  if (error || !leader) {
    return NextResponse.json({ leaderOf: null, changes: [], isDirector: director });
  }
  const { data } = await leader.sb
    .from('content_changes')
    .select('id, notes, approved, status, created_at')
    .eq('changed_by', leader.userId)
    .eq('table_name', TABLE)
    .order('created_at', { ascending: false })
    .limit(5);
  return NextResponse.json({ leaderOf: leader.ssa.slug, changes: data ?? [], isDirector: director });
}

// Optional helper: plain-language request becomes a pending change for Review
// (AI/USM-wide path). Leaders can also edit My page directly.
export async function POST(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const requestText = str(body.request, 4000);
  if (!requestText) return badRequest('Describe what you would like changed');

  const [current, { data: row }] = await Promise.all([
    getChapterPageContent(leader.ssa.id, leader.sb),
    leader.sb.from('chapter_page_content').select('id').eq('ssa_id', leader.ssa.id).maybeSingle(),
  ]);
  const parsed = parseChangeRequest(requestText, current);

  const { data, error: dbErr } = await leader.sb
    .from('content_changes')
    .insert({
      table_name: TABLE,
      row_id: row?.id ?? null,
      field_name: parsed.target ?? 'unspecified',
      before_json: { ssa_id: leader.ssa.id, ...current },
      after_json: parsed.after,
      changed_by: leader.userId,
      source: 'human',
      actor_kind: 'human',
      status: 'pending',
      approved: null,
      requested_by_role: 'ssa_leader',
      ssa_id: leader.ssa.id,
      notes: requestText,
    })
    .select('id, notes, approved, status, created_at')
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
