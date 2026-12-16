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

const ALLOWED_TARGETS = ['ssas', 'events', 'blog_posts', 'resources', 'opportunities', 'programs'];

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

  const helper = str(body.helper, 120);
  const target_table = str(body.target_table, 60);
  const summary = str(body.summary, 500);
  const proposed_value = str(body.proposed_value, 20_000);
  if (!helper || !target_table || !summary || !proposed_value) {
    return NextResponse.json(
      { error: 'helper, target_table, summary and proposed_value are required strings' },
      { status: 400 }
    );
  }
  if (!ALLOWED_TARGETS.includes(target_table)) {
    return NextResponse.json({ error: `target_table must be one of: ${ALLOWED_TARGETS.join(', ')}` }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin()
      .from('content_changes')
      .insert({
        source: 'ai',
        proposed_by: helper,
        target_table,
        target_id: str(body.target_id, 80),
        field: str(body.field, 80),
        summary,
        proposed_value,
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
