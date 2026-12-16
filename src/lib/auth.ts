import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { supabaseServer } from '@/lib/supabase-server';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import { homePathForRole, normalizeRole, type Role } from '@/lib/roles';

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  ssa_id: string | null;
  role: Role;
};

export type AuthSession = { user: User };

/**
 * Current signed-in user, verified against Supabase Auth (getUser, not the
 * cookie-only getSession). Returns null when signed out, when Supabase isn't
 * configured, or on any error.
 */
export async function getSession(): Promise<AuthSession | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await supabaseServer().auth.getUser();
    if (error || !data.user) return null;
    return { user: data.user };
  } catch {
    return null;
  }
}

/**
 * Profile row for the signed-in user. A signed-in user with no profile row
 * (or a row with an unrecognised role) comes back as a `viewer`.
 */
export async function getProfile(): Promise<Profile | null> {
  const session = await getSession();
  if (!session) return null;
  const { user } = session;
  const fallback: Profile = {
    id: user.id,
    email: user.email ?? null,
    full_name: null,
    ssa_id: null,
    role: 'viewer',
  };
  try {
    const { data } = await supabaseServer()
      .from('profiles')
      .select('id, full_name, ssa_id, role')
      .eq('id', user.id)
      .maybeSingle();
    if (!data) return fallback;
    return {
      id: user.id,
      email: user.email ?? null,
      full_name: (data as any).full_name ?? null,
      ssa_id: (data as any).ssa_id ?? null,
      role: normalizeRole((data as any).role),
    };
  } catch {
    return fallback;
  }
}

/**
 * Page/route guard. Signed-out → /login; signed in with a disallowed role →
 * that role's home (or `opts.redirectTo`). Returns the profile when allowed.
 */
export async function requireRole(
  allowed: Role | Role[],
  opts: { redirectTo?: string } = {},
): Promise<Profile> {
  const list = Array.isArray(allowed) ? allowed : [allowed];
  const profile = await getProfile();
  if (!profile) redirect('/login');
  if (!list.includes(profile.role)) {
    // Pass `redirectTo` when guarding a page under the role's own home path
    // (e.g. a director-only page inside /dashboard) to avoid a redirect loop.
    redirect(opts.redirectTo ?? homePathForRole(profile.role));
  }
  return profile;
}
