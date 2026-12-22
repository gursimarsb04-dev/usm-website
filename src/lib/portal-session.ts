// The signed-in chapter leader's SSA, for the chapter tools that used to sit behind the PIN login.
// The PIN cookie is retired: the chapter comes from the magic-link session (profiles.ssa_id).
import { getPortalContext } from './portal';
import { supabaseAdmin } from './supabase-admin';

export async function getChapterSsaId(): Promise<string | null> {
  const ctx = await getPortalContext();
  return ctx.status === 'ok' && ctx.role === 'ssa_leader' && ctx.ssa ? ctx.ssa.id : null;
}

export async function getChapterSsa() {
  const id = await getChapterSsaId();
  if (!id) return null;
  const { data } = await supabaseAdmin().from('ssas').select('*').eq('id', id).single();
  return data;
}
