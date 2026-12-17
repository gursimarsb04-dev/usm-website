import { NextResponse } from 'next/server';
import { getLeader } from '@/lib/ssa-auth';

/** Resolve the leader for an API route, or the JSON error response to return. */
export async function requireLeader() {
  const l = await getLeader();
  if (l.status === 'ok') return { leader: l, error: null } as const;
  const map = {
    'no-env': [503, 'Database is not configured'],
    'signed-out': [401, 'Please sign in'],
    'wrong-role': [403, 'Only SSA leaders can do this'],
    'no-chapter': [403, 'Your account is not linked to a chapter yet'],
  } as const;
  const [status, message] = map[l.status];
  return { leader: null, error: NextResponse.json({ error: message }, { status }) } as const;
}

export function str(v: unknown, max = 5000): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
