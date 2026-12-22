import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal, str } from '@/lib/portal-api';
import { isRecordType, isUuid, NOTE_VERBS, TABLE } from '@/lib/crm';

export const dynamic = 'force-dynamic';

// Log a note, call, meeting or email on a record; it also updates last contact.
export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  if (!isRecordType(b.type) || !isUuid(b.id)) return badRequest('Bad record');
  const verb = NOTE_VERBS.includes(b.verb) ? b.verb : 'note';
  const summary = str(b.summary, 2000);
  if (!summary) return badRequest('Write something first');
  const db = portalDb();
  const { data: rec } = await db.from(TABLE[b.type as 'person']).select('id').eq('id', b.id).maybeSingle();
  if (!rec) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { error: dbErr } = await db.from('activity').insert({ subject_type: b.type, subject_id: b.id, verb, summary, actor_id: ctx.userId });
  if (dbErr) return badRequest(dbErr.message);
  if (verb !== 'note') {
    await db.from(TABLE[b.type as 'person']).update({ last_contact_on: new Date().toISOString().slice(0, 10) }).eq('id', b.id);
  }
  return NextResponse.json({ ok: true });
}
