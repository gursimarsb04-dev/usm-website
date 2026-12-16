import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { getChapterPageContent } from '@/lib/ssa-page-content-server';
import { parseChangeRequest } from '@/lib/ssa-ai';

export const dynamic = 'force-dynamic';

// Creates a pending `content_changes` row from a plain-language request typed
// into the "Update this page" panel on /ssa/[slug]. Nothing is applied to the
// live page; a USM reviewer approves it first. `before` is a snapshot of the
// chapter's current page fields; `after` is null until AI parsing exists.
const TABLE = 'chapter_page_content';

// Lets the (statically cached) public page ask, client-side, whether the
// signed-in visitor leads this chapter, and lists their recent proposals.
// content_changes RLS only lets a user read rows they logged themselves.
export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return NextResponse.json({ leaderOf: null, changes: [] });
  const { data } = await leader.sb
    .from('content_changes')
    .select('id, notes, approved, created_at')
    .eq('changed_by', leader.userId)
    .eq('table_name', TABLE)
    .order('created_at', { ascending: false })
    .limit(5);
  return NextResponse.json({ leaderOf: leader.ssa.slug, changes: data ?? [] });
}

// Logs a pending (approved = null) human-sourced content_changes row from a
// plain-language request typed into the "Update this page" panel. Nothing is
// applied to the live page; a director approves it first.
//   table_name/row_id  chapter_page_content row for this chapter (null if the
//                      chapter has not saved page content yet)
//   field_name         parsed target field, or 'unspecified' until AI parsing exists
//   before_json        { ssa_id, ...current page fields } snapshot
//   after_json         null (stub) until AI parsing fills in the proposal
//   notes              the leader's request, verbatim
export async function POST(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const requestText = str(body.request, 4000);
  if (!requestText) return badRequest('Describe what you would like changed');

  const [current, { data: row }] = await Promise.all([
    getChapterPageContent(leader.ssa.id),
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
      approved: null,
      notes: requestText,
    })
    .select('id, notes, approved, created_at')
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
