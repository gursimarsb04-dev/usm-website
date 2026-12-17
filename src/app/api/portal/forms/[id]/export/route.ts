import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { answerToText, OTHER_PREFIX, type Question } from '@/lib/forms';

export const dynamic = 'force-dynamic';

function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  // Neutralize spreadsheet formula injection from respondent-entered text.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// GET /api/portal/forms/:id/export: one row per response, one column per question.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const { error } = await requirePortal(['director']);
  if (error) return error;
  const db = portalDb();

  const { data: form } = await db.from('forms').select('slug, questions').eq('id', params.id).maybeSingle();
  if (!form) return badRequest('Form not found');

  const rows: any[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error: dbErr } = await db
      .from('form_responses')
      .select('id, created_at, name, email, answers, question_labels, registration:registrations(payment_status, price_cents, ticket_tier, discount_code)')
      .eq('form_id', params.id)
      .order('created_at', { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (dbErr) return badRequest(dbErr.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  // Current questions first, then any answered question that has since been deleted.
  const questions = ((form.questions ?? []) as Question[]).filter((q) => q.type !== 'statement');
  const cols: { id: string; label: string }[] = questions.map((q) => ({ id: q.id, label: q.label }));
  const known = new Set(cols.map((c) => c.id));
  for (const r of rows) {
    for (const id of Object.keys(r.answers ?? {})) {
      if (!known.has(id)) {
        known.add(id);
        cols.push({ id, label: `${r.question_labels?.[id] ?? id} (removed)` });
      }
    }
  }

  const hasPayment = rows.some((r) => r.registration);
  const header = ['Submitted at', 'Name', 'Email', ...(hasPayment ? ['Payment', 'Amount', 'Tier', 'Discount code'] : []), ...cols.map((c) => c.label)];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    const reg = r.registration;
    lines.push(
      [
        r.created_at,
        r.name,
        r.email,
        ...(hasPayment ? [reg?.payment_status ?? '', reg ? (reg.price_cents / 100).toFixed(2) : '', reg?.ticket_tier ?? '', reg?.discount_code ?? ''] : []),
        ...cols.map((c) => answerToText(r.answers?.[c.id]).split(OTHER_PREFIX).join('')),
      ]
        .map(csvCell)
        .join(',')
    );
  }

  const date = new Date().toISOString().slice(0, 10);
  return new Response('\uFEFF' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${form.slug}-responses-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
