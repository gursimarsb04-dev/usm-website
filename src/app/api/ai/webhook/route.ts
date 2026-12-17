import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';

// Webhook for external AI agents to propose content changes. See docs/AI_HOOKS.md.
//
// Agents never write live content. Each POST creates a `content_changes` row
// with source = 'ai' and approved = null; a Director approves or rejects it
// in /dashboard/ai.
//
// Auth: `Authorization: Bearer <AI_WEBHOOK_SECRET>`. Without the env var set the
// endpoint is disabled (503).

const ALLOWED_TARGETS = [
  'page_sections',
  'announcements',
  'faqs',
  'programs_content',
  'team_members',
  'chapter_page_content',
  'events',
  'ssas',
];

function authorized(req: Request) {
  const secret = process.env.AI_WEBHOOK_SECRET;
  if (!secret) return null;
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const str = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;

export async function POST(req: Request) {
  const ok = authorized(req);
  if (ok === null) return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 });
  if (!ok) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const table_name = str(body.table_name, 60) ?? str(body.target_table, 60);
  const field_name = str(body.field_name, 80) ?? str(body.field, 80) ?? 'body';
  const notes = str(body.notes, 500) ?? str(body.summary, 500);
  if (!table_name) {
    return NextResponse.json({ error: 'table_name is required' }, { status: 400 });
  }
  if (!ALLOWED_TARGETS.includes(table_name)) {
    return NextResponse.json(
      { error: `table_name must be one of: ${ALLOWED_TARGETS.join(', ')}` },
      { status: 400 },
    );
  }

  const row_id = str(body.row_id, 80) ?? str(body.target_id, 80);
  const before_json = body.before ?? body.before_json ?? null;
  const after_json = body.after ?? body.after_json ?? body.proposed_value ?? null;
  if (after_json == null) {
    return NextResponse.json({ error: 'after / after_json is required' }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin()
      .from('content_changes')
      .insert({
        source: 'ai',
        table_name,
        row_id,
        field_name,
        before_json,
        after_json: typeof after_json === 'string' ? { value: after_json } : after_json,
        notes,
        approved: null,
      })
      .select('id')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, id: data.id, status: 'pending_review' }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Insert failed' }, { status: 500 });
  }
}
