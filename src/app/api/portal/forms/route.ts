import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { newQuestionId } from '@/lib/forms';

export const dynamic = 'force-dynamic';

// POST /api/portal/forms  { title?, fromId? }
// Creates a draft form, either blank (with a name + email question to start)
// or as a copy of an existing form (questions + settings, never responses).
export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const db = portalDb();

  let base: any = null;
  const fromId = str(body.fromId, 64);
  if (fromId) {
    const { data } = await db.from('forms').select('*').eq('id', fromId).maybeSingle();
    if (!data) return badRequest('Form to copy was not found');
    base = data;
  }

  const title = str(body.title, 200) || (base ? `${base.title} (copy)` : 'Untitled form');
  const slugBase =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'form';
  const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;

  const row = {
    slug,
    title,
    description: base?.description ?? null,
    status: 'draft',
    event_slug: base?.event_slug ?? null,
    questions: base?.questions ?? [
      { id: newQuestionId(), type: 'short_text', label: "What's your name?", required: true, mapTo: 'name' },
      { id: newQuestionId(), type: 'email', label: "What's your email?", required: true, mapTo: 'email' },
    ],
    settings: base?.settings ?? { sendConfirmation: true, notifyEmails: ctx.email ? [ctx.email] : [] },
    created_by: ctx.userId,
    updated_by: ctx.userId,
  };
  const { data, error: dbErr } = await db.from('forms').insert(row).select('id').single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({ id: data.id });
}
