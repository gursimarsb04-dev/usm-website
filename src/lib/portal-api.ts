import { NextResponse } from 'next/server';
import { getPortalContext, type OkPortal, type PortalRole } from '@/lib/portal';
import { isDirector } from '@/lib/roles';

export async function requirePortal(roles?: PortalRole[]): Promise<
  { ctx: OkPortal; error?: undefined } | { ctx?: undefined; error: NextResponse }
> {
  const ctx = await getPortalContext();
  if (ctx.status === 'no-env') {
    return { error: NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 }) };
  }
  if (ctx.status === 'no-auth') {
    return { error: NextResponse.json({ error: 'Not signed in' }, { status: 401 }) };
  }
  if (ctx.status !== 'ok') {
    return { error: NextResponse.json({ error: ctx.reason }, { status: 403 }) };
  }
  if (roles && !roles.includes(ctx.role)) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { ctx };
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function str(v: unknown, max = 2000) {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

export function requireDirector(ctx: OkPortal) {
  return ctx.role === 'director';
}
