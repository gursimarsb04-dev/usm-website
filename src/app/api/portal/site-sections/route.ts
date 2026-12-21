import { NextResponse } from 'next/server';
import { portalDb } from '@/lib/portal';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { isValidSection, SECTION_GUARDS } from '@/lib/site-sections';

export const dynamic = 'force-dynamic';

// POST { page_slug, section_key, content, sikhi_review? }
// Proposes an edit to an editable website block. Nothing changes on the site until a director approves
// it in /portal/review (and, for Gurbani/Sikhi content, a named Sikhi reviewer signs off first).
export async function POST(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;

  let body: { page_slug?: unknown; section_key?: unknown; content?: unknown; sikhi_review?: unknown };
  try {
    body = await req.json();
  } catch {
    return badRequest('Invalid JSON body');
  }
  const id = `${body.page_slug}/${body.section_key}`;
  if (!(id in SECTION_GUARDS)) {
    return badRequest(`Unknown block. Editable blocks: ${Object.keys(SECTION_GUARDS).join(', ')}`);
  }
  if (!isValidSection(id, body.content)) return badRequest(`content does not have the shape ${id} needs`);

  const { data, error: rpcErr } = await portalDb().rpc('request_site_edit', {
    p_page_slug: body.page_slug,
    p_section_key: body.section_key,
    p_content: body.content,
    p_sikhi: body.sikhi_review === true,
  });
  if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: rpcErr.code === '42501' ? 403 : 400 });
  return NextResponse.json({ ok: true, approval: data });
}
