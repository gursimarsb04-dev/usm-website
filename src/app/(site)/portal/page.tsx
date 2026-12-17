import { redirect } from 'next/navigation';
import { getPortalContext } from '@/lib/portal';

export default async function PortalHome() {
  const ctx = await getPortalContext();
  if (ctx.status !== 'ok') return null;
  if (ctx.role === 'ssa_leader') redirect('/portal/chapter');
  if (ctx.role === 'sevadaar') redirect('/portal/my-work');
  redirect('/portal/inbox');
}
