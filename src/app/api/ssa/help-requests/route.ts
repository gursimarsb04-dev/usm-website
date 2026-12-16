import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { HELP_CATEGORIES, HELP_URGENCIES } from '@/lib/ssa-help';

export const dynamic = 'force-dynamic';

const CATEGORIES: string[] = HELP_CATEGORIES.map((c) => c.value);
const URGENCIES: string[] = HELP_URGENCIES.map((u) => u.value);

export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const { data, error: dbErr } = await leader.sb
    .from('help_requests')
    .select('id, category, description, urgency, status, director_response, created_at')
    .eq('ssa_id', leader.ssa.id)
    .order('created_at', { ascending: false });
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const category = str(body.category, 40);
  const description = str(body.description);
  const urgency = str(body.urgency, 20) ?? 'normal';
  if (!category || !CATEGORIES.includes(category)) return badRequest('Pick a category');
  if (!description) return badRequest('Describe what you need help with');
  if (!URGENCIES.includes(urgency)) return badRequest('Invalid urgency');

  const { data, error: dbErr } = await leader.sb
    .from('help_requests')
    .insert({ ssa_id: leader.ssa.id, submitted_by: leader.userId, category, description, urgency })
    .select('id, category, description, urgency, status, director_response, created_at')
    .single();
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json(data);
}
