import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isSlug, slugify } from '@/lib/dashboard-slug';
import { cleanDashboard } from '@/lib/dashboard-save';

export const dynamic = 'force-dynamic';

// Create a draft. Publishing is a separate step (approval for chapter, funder and public audiences).
export async function POST(req: Request) {
  const { ctx, error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const c = await cleanDashboard(body);
  if ('error' in c) return badRequest(c.error as string);
  const slug = body.slug ? String(body.slug) : slugify(c.row.title);
  if (!isSlug(slug)) return badRequest('The link name may use lower-case letters, numbers and dashes');
  const { data, error: dbErr } = await portalDb().from('dashboards')
    .insert({ ...c.row, slug, owner_id: ctx.userId, status: 'draft', created_by: 'human' }).select('id, slug').single();
  if (dbErr) return badRequest(dbErr.code === '23505' ? 'That link name is taken' : dbErr.message);
  return NextResponse.json(data);
}
