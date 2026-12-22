// Director check for the former /admin tools (now /portal/admin). The username/password login and its
// default credentials are retired: access comes from the signed-in Supabase session and the profile role.
import { getPortalContext } from './portal';

export async function isDirectorSession(): Promise<boolean> {
  const ctx = await getPortalContext();
  return ctx.status === 'ok' && ctx.role === 'director';
}
