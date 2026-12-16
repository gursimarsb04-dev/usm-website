// Session + role resolution for the SSA leader dashboard (/ssa) and its APIs.
//
// Everything runs on the signed-in user's own Supabase session (anon key +
// auth cookies), never the service role, so Row Level Security is what actually
// limits a leader to their own chapter. This helper only decides which friendly
// message to show (or which HTTP status to return) when access isn't available.
import { cache } from 'react';
import { supabaseServer } from '@/lib/supabase-server';

export type LeaderState =
  | { status: 'no-env' }
  | { status: 'signed-out' }
  | { status: 'wrong-role'; role: string | null }
  | { status: 'no-chapter' }
  | {
      status: 'ok';
      sb: ReturnType<typeof supabaseServer>;
      userId: string;
      email: string | null;
      fullName: string | null;
      ssa: { id: string; slug: string; name: string; school: string; status: string };
    };

export function supabaseConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export const getLeader = cache(async (): Promise<LeaderState> => {
  if (!supabaseConfigured()) return { status: 'no-env' };
  try {
    const sb = supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return { status: 'signed-out' };

    const { data: profile } = await sb
      .from('profiles')
      .select('role, ssa_id, full_name')
      .eq('id', user.id)
      .maybeSingle();
    if (!profile || profile.role !== 'ssa_leader') {
      return { status: 'wrong-role', role: profile?.role ?? null };
    }
    if (!profile.ssa_id) return { status: 'no-chapter' };

    const { data: ssa } = await sb
      .from('ssas')
      .select('id, slug, name, school, status')
      .eq('id', profile.ssa_id)
      .maybeSingle();
    if (!ssa) return { status: 'no-chapter' };

    return { status: 'ok', sb, userId: user.id, email: user.email ?? null, fullName: profile.full_name ?? null, ssa };
  } catch {
    return { status: 'no-env' };
  }
});

export const LOGIN_HREF = '/login?next=/portal/chapter';
