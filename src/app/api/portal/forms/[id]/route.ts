import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { sanitizeQuestions, sanitizeSettings, validateFormDef } from '@/lib/forms';
import { getCatalogEvent } from '@/lib/events-catalog';

export const dynamic = 'force-dynamic';

const STATUSES = new Set(['draft', 'open', 'closed']);

// PATCH /api/portal/forms/:id: save the builder's state.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const questions = sanitizeQuestions(body.questions);
  const slug = str(body.slug, 61).toLowerCase();
  const title = str(body.title, 200);
  const problems = validateFormDef({ slug, title, questions });

  const status = str(body.status, 10);
  if (!STATUSES.has(status)) problems.push('Invalid status.');

  const eventSlug = str(body.event_slug, 100) || null;
  if (eventSlug) {
    const event = getCatalogEvent(eventSlug);
    if (!event) problems.push('Linked event not found.');
    const mapped = new Set(questions.map((q) => q.mapTo));
    if (!mapped.has('name') || !mapped.has('email')) {
      problems.push('A form linked to an event needs questions saved as "Full name" and "Email".');
    }
  }

  let closesAt: string | null = null;
  if (body.closes_at) {
    const d = new Date(String(body.closes_at));
    if (Number.isNaN(d.getTime())) problems.push('Invalid close date.');
    else closesAt = d.toISOString();
  }
  if (status === 'open' && !questions.some((q) => q.type !== 'statement')) {
    problems.push('Add at least one question before opening the form.');
  }
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });

  const { data, error: dbErr } = await portalDb()
    .from('forms')
    .update({
      slug,
      title,
      description: str(body.description, 2000) || null,
      status,
      closes_at: closesAt,
      event_slug: eventSlug,
      questions,
      settings: sanitizeSettings(body.settings),
      updated_by: ctx.userId,
    })
    .eq('id', params.id)
    .select('updated_at')
    .single();
  if (dbErr) {
    if (dbErr.code === '23505') return badRequest('That link name is already used by another form.');
    return badRequest(dbErr.message);
  }
  return NextResponse.json({ ok: true, updated_at: data.updated_at });
}

// DELETE /api/portal/forms/:id: only forms with no responses, so collected
// data can't be wiped by accident. Close a form instead to stop responses.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const db = portalDb();
  const { count } = await db.from('form_responses').select('id', { count: 'exact', head: true }).eq('form_id', params.id);
  if ((count ?? 0) > 0) return badRequest('This form has responses. Close it instead of deleting it.');
  const { error: dbErr } = await db.from('forms').delete().eq('id', params.id);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ ok: true });
}
