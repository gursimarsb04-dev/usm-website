import { cache } from 'react';
import { supabaseServer } from './supabase-server';
import { isSupabaseConfigured } from './supabase-config';
import { isDirector, isSevadaar, normalizeRole, type Role } from './roles';

export type PortalRole = 'director' | 'sevadaar' | 'ssa_leader';

export type PortalContext =
  | {
      status: 'ok';
      role: PortalRole;
      userId: string;
      name: string | null;
      email: string | null;
      ssa: { id: string; slug: string; name: string; school: string } | null;
    }
  | { status: 'no-env' }
  | { status: 'no-auth' }
  | { status: 'no-access'; reason: string };

export const portalConfigured = () => isSupabaseConfigured();

export const getPortalContext = cache(async (): Promise<PortalContext> => {
  if (!portalConfigured()) return { status: 'no-env' };
  try {
    const sb = supabaseServer();
    const { data: auth, error: authErr } = await sb.auth.getUser();
    if (authErr || !auth?.user) return { status: 'no-auth' };

    const { data: profile, error: profErr } = await sb
      .from('profiles')
      .select('full_name, role, ssa_id')
      .eq('id', auth.user.id)
      .maybeSingle();
    if (profErr) return { status: 'no-access', reason: 'Could not read your profile.' };

    const role = normalizeRole(profile?.role);
    const base = {
      userId: auth.user.id,
      name: (profile?.full_name as string | null) ?? null,
      email: auth.user.email ?? null,
    };

    if (isDirector(role)) {
      return { status: 'ok', role: 'director', ssa: null, ...base };
    }
    if (isSevadaar(role)) {
      return { status: 'ok', role: 'sevadaar', ssa: null, ...base };
    }
    if (role === 'ssa_leader') {
      if (!profile?.ssa_id) {
        return { status: 'no-access', reason: 'Your account is not linked to a chapter yet.' };
      }
      const { data: ssa } = await sb
        .from('ssas')
        .select('id, slug, name, school')
        .eq('id', profile.ssa_id)
        .maybeSingle();
      if (!ssa) return { status: 'no-access', reason: 'Your chapter could not be found.' };
      return { status: 'ok', role: 'ssa_leader', ssa, ...base };
    }
    return { status: 'no-access', reason: 'Your account does not have portal access yet.' };
  } catch {
    return { status: 'no-env' };
  }
});

export type OkPortal = Extract<PortalContext, { status: 'ok' }>;

export async function okPortal(roles?: PortalRole[]): Promise<OkPortal | null> {
  const ctx = await getPortalContext();
  if (ctx.status !== 'ok') return null;
  if (roles && !roles.includes(ctx.role)) return null;
  return ctx;
}

export function portalDb() {
  return supabaseServer();
}

export async function safeQuery<T = Record<string, any>>(
  query: PromiseLike<{ data: any; error: { message: string } | null }>
): Promise<{ data: T[]; error: string | null }> {
  try {
    const { data, error } = await query;
    if (error) return { data: [], error: error.message };
    return { data: (data ?? []) as T[], error: null };
  } catch (e) {
    return { data: [], error: e instanceof Error ? e.message : 'Query failed' };
  }
}

/** Is this person a named Sikhi reviewer (approval_reviewers, migration 021)? RLS lets people read their own row. */
export const isSikhiReviewer = cache(async (userId: string): Promise<boolean> => {
  const { data } = await safeQuery(portalDb().from('approval_reviewers').select('role').eq('profile_id', userId).eq('role', 'sikhi').limit(1));
  return data.length > 0;
});
