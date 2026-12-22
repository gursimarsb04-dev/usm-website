import { NextResponse } from 'next/server';
import { requirePortal } from '@/lib/portal-api';
import { portalDb } from '@/lib/portal';
import { toCsv } from '@/lib/metrics-data';
import type { SnapshotRow } from '@/lib/dashboard-spec';

// CSV of one metric's snapshot rows. Uses the signed-in client, so RLS decides the rows:
// a chapter leader gets only their chapter; director-only metrics return 404 for others.
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { key: string } }) {
  const auth = await requirePortal();
  if (auth.error) return auth.error;
  if (!/^[a-z0-9_]+$/.test(params.key)) return NextResponse.json({ error: 'Bad metric key' }, { status: 400 });

  const db = portalDb();
  const { data: def } = await db.from('metric_definitions').select('key').eq('key', params.key).eq('status', 'approved').maybeSingle();
  if (!def) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data, error } = await db
    .from('metric_snapshots')
    .select('metric_key, period, dims, value, computed_at, source_ref')
    .eq('metric_key', params.key)
    .order('period')
    .limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return new NextResponse(toCsv((data ?? []) as SnapshotRow[]), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${params.key}.csv"`,
      'cache-control': 'private, no-store',
    },
  });
}
