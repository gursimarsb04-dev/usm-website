import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { GRANT_STAGES, DRAFT_ZERO_CHECKLIST } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

const STAGE_KEYS = new Set<string>(GRANT_STAGES.map((s) => s.key));

export async function GET() {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  let q = portalDb().from('grants').select('*').order('deadline', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  const { data, error: dbErr } = await q;
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const title = str(body.title, 200);
  const funder = str(body.funder, 200);
  if (!title || !funder) return badRequest('Title and funder are required');
  const stage = str(body.stage, 40) || 'research';
  if (!STAGE_KEYS.has(stage)) return badRequest('Invalid stage');

  const checklist = DRAFT_ZERO_CHECKLIST.map((i) => ({ item: i.label, done: false }));
  const row = {
    title,
    funder,
    amount: body.amount === '' || body.amount == null ? null : Number(body.amount),
    deadline: str(body.deadline, 20) || null,
    platform_url: str(body.platform_url, 500) || null,
    owner_id: str(body.owner_id, 64) || null,
    doc_link: str(body.doc_link, 500) || null,
    drive_folder_url: str(body.drive_folder_url, 500) || null,
    notes: str(body.notes, 4000) || null,
    stage,
    draft_zero_checklist: checklist,
    stage_changed_at: new Date().toISOString(),
  };
  const { data, error: dbErr } = await portalDb().from('grants').insert(row).select('*').single();
  if (dbErr) return badRequest(dbErr.message);
  if (data?.id) {
    await portalDb().from('grant_stage_history').insert({
      grant_id: data.id,
      from_stage: null,
      to_stage: stage,
      changed_by: ctx.userId,
    });
  }
  return NextResponse.json(data);
}
