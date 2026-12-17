import { NextResponse } from 'next/server';
import { requireLeader, str, badRequest } from '@/lib/ssa-api';
import { normalizePageContent, sanitizeLeaders, sanitizeSocials, sanitizeUrl } from '@/lib/ssa-page-content';
import { isValidSubdomain, sanitizeSubdomain } from '@/lib/subdomain';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const [{ data, error: dbErr }, { data: ssa }] = await Promise.all([
    leader.sb.from('chapter_page_content').select('*').eq('ssa_id', leader.ssa.id).maybeSingle(),
    leader.sb.from('ssas').select('leaders_confirmed, slug').eq('id', leader.ssa.id).maybeSingle(),
  ]);
  if (dbErr) return badRequest(dbErr.message);
  return NextResponse.json({
    ...normalizePageContent(data),
    leaders_confirmed: Boolean(ssa?.leaders_confirmed),
    slug: ssa?.slug ?? leader.ssa.slug,
  });
}

// Chapter-owned fields publish immediately, are logged in content_changes, and
// can be reverted by a director from Review. leaders_confirmed is an explicit
// toggle — never inferred from saving leader names.
export async function PUT(req: Request) {
  const { leader, error } = await requireLeader();
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const rawJoin = str(body.join_url, 500);
  const join_url = rawJoin ? sanitizeUrl(rawJoin) : null;
  if (rawJoin && !join_url) return badRequest('Join link must be a valid URL');

  const rawLogo = str(body.logo_url, 500);
  const logo_url = rawLogo ? sanitizeUrl(rawLogo) : null;
  if (rawLogo && !logo_url) return badRequest('Logo URL must be a valid URL');

  const rawCover = str(body.cover_photo_url, 500);
  const cover_photo_url = rawCover ? sanitizeUrl(rawCover) : null;
  if (rawCover && !cover_photo_url) return badRequest('Cover photo URL must be a valid URL');

  const rawSub = typeof body.subdomain === 'string' ? body.subdomain.trim().toLowerCase() : '';
  let subdomain: string | null = null;
  if (rawSub) {
    subdomain = sanitizeSubdomain(rawSub);
    if (!subdomain || !isValidSubdomain(subdomain)) {
      return badRequest('Subdomain must be 2–63 lowercase letters, numbers, or hyphens (no reserved words)');
    }
  }

  const leaders = sanitizeLeaders(body.leaders);
  const socials = sanitizeSocials(body.socials);
  const about = str(body.about, 6000);
  const tagline = str(body.tagline, 160);
  const welcome_text = str(body.welcome_text, 2000);
  const meets_when = str(body.meets_when, 200);
  const meets_where = str(body.meets_where, 200);
  const leaders_confirmed = Boolean(body.leaders_confirmed);
  const markConfirmed = body.confirm_now === true;

  const { data: beforeRow } = await leader.sb
    .from('chapter_page_content')
    .select('*')
    .eq('ssa_id', leader.ssa.id)
    .maybeSingle();

  const { data: beforeSsa } = await leader.sb
    .from('ssas')
    .select('leaders_confirmed')
    .eq('id', leader.ssa.id)
    .maybeSingle();

  const row = {
    ssa_id: leader.ssa.id,
    about,
    leaders,
    socials,
    join_url,
    tagline,
    welcome_text,
    meets_when,
    meets_where,
    logo_url,
    cover_photo_url,
    subdomain,
    ...(markConfirmed ? { last_confirmed_at: new Date().toISOString() } : {}),
  };
  const { data, error: dbErr } = await leader.sb
    .from('chapter_page_content')
    .upsert(row, { onConflict: 'ssa_id' })
    .select('*')
    .single();
  if (dbErr) {
    if (/subdomain|unique|duplicate/i.test(dbErr.message)) {
      return badRequest('That subdomain is already taken');
    }
    return badRequest(dbErr.message);
  }

  if (Boolean(beforeSsa?.leaders_confirmed) !== leaders_confirmed) {
    await leader.sb.from('ssas').update({ leaders_confirmed }).eq('id', leader.ssa.id);
  }

  const fields: Array<{ field: string; before: unknown; after: unknown }> = [
    { field: 'about', before: beforeRow?.about ?? null, after: about || null },
    { field: 'join_url', before: beforeRow?.join_url ?? null, after: join_url },
    { field: 'socials', before: beforeRow?.socials ?? {}, after: socials },
    { field: 'leaders', before: beforeRow?.leaders ?? [], after: leaders },
    { field: 'tagline', before: beforeRow?.tagline ?? null, after: tagline || null },
    { field: 'welcome_text', before: beforeRow?.welcome_text ?? null, after: welcome_text || null },
    { field: 'meets_when', before: beforeRow?.meets_when ?? null, after: meets_when || null },
    { field: 'meets_where', before: beforeRow?.meets_where ?? null, after: meets_where || null },
    { field: 'logo_url', before: beforeRow?.logo_url ?? null, after: logo_url },
    { field: 'cover_photo_url', before: beforeRow?.cover_photo_url ?? null, after: cover_photo_url },
    { field: 'subdomain', before: beforeRow?.subdomain ?? null, after: subdomain },
  ];

  const logs = fields
    .filter((f) => JSON.stringify(f.before) !== JSON.stringify(f.after))
    .map((f) => ({
      table_name: 'chapter_page_content',
      row_id: data.id,
      field_name: f.field,
      before_json: f.before,
      after_json: f.after,
      changed_by: leader.userId,
      source: 'human',
      actor_kind: 'human',
      status: 'applied',
      approved: true,
      approved_by: leader.userId,
      approved_at: new Date().toISOString(),
      applied_at: new Date().toISOString(),
      requested_by_role: 'ssa_leader',
      ssa_id: leader.ssa.id,
      notes: 'Chapter page published by leader',
    }));

  if (Boolean(beforeSsa?.leaders_confirmed) !== leaders_confirmed) {
    logs.push({
      table_name: 'ssas',
      row_id: leader.ssa.id,
      field_name: 'leaders_confirmed',
      before_json: Boolean(beforeSsa?.leaders_confirmed),
      after_json: leaders_confirmed,
      changed_by: leader.userId,
      source: 'human',
      actor_kind: 'human',
      status: 'applied',
      approved: true,
      approved_by: leader.userId,
      approved_at: new Date().toISOString(),
      applied_at: new Date().toISOString(),
      requested_by_role: 'ssa_leader',
      ssa_id: leader.ssa.id,
      notes: 'Show board on public page toggle',
    } as any);
  }

  if (logs.length) {
    await leader.sb.from('content_changes').insert(logs);
  }

  return NextResponse.json({
    ...normalizePageContent(data),
    leaders_confirmed,
    slug: leader.ssa.slug,
  });
}
