import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { sendEmail, escapeHtml } from '@/lib/email';
import { CONTACT_EMAIL } from '@/lib/site';
import { clientIp, field, isBot, rateLimited, validEmail } from '@/lib/form-guard';
import { programFallbacks } from '@/lib/program-fallbacks';

// Program sign-up (replaces the LSAT Prep and Salok Mahala 9 Google Forms).
// One row per program + email in program_interest (migration 016); a repeat
// sign-up is treated as success.
const OPEN = new Set(programFallbacks.filter((p) => p.interestForm).map((p) => p.slug));

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (isBot(body)) return NextResponse.json({ ok: true });
  if (rateLimited('program-interest', clientIp(req))) {
    return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
  }

  const program = field(body.program, 80);
  const name = field(body.name, 120);
  const email = field(body.email, 254)?.toLowerCase() ?? null;
  const school = field(body.school, 160);
  const message = field(body.message, 2000);
  const source = field(body.source, 40);

  if (!program || !OPEN.has(program)) {
    return NextResponse.json({ error: 'Sign-ups for this program are not open.' }, { status: 400 });
  }
  if (!name || !validEmail(email)) {
    return NextResponse.json({ error: 'Name and a valid email are required.' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin()
    .from('program_interest')
    .upsert(
      { program_slug: program, name, email, school, message, source },
      { onConflict: 'program_slug,email', ignoreDuplicates: true }
    )
    .select('id');

  if (error) {
    console.error('[program-interest] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not submit. Please try again.' }, { status: 500 });
  }

  const isNew = !!data?.length;
  if (isNew) {
    const title = programFallbacks.find((p) => p.slug === program)?.title ?? program;
    await sendEmail({
      to: CONTACT_EMAIL,
      subject: `${title} sign-up: ${name}`,
      replyTo: email,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1B2430">
          <h2 style="color:#0A2A47">New ${escapeHtml(title)} sign-up</h2>
          <table style="font-size:14px;line-height:1.7">
            <tr><td style="color:#5A6573;padding-right:12px">Name</td><td>${escapeHtml(name)}</td></tr>
            <tr><td style="color:#5A6573;padding-right:12px">Email</td><td>${escapeHtml(email)}</td></tr>
            <tr><td style="color:#5A6573;padding-right:12px">School</td><td>${escapeHtml(school || '—')}</td></tr>
            <tr><td style="color:#5A6573;padding-right:12px;vertical-align:top">Note</td><td>${escapeHtml(message || '—').replace(/\n/g, '<br>')}</td></tr>
          </table>
          <p style="font-size:12px;color:#5A6573;margin-top:20px">See all sign-ups in the portal: Signups.</p>
        </div>`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, already: !isNew });
}
