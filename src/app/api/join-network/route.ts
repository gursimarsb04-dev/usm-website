import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { sendEmail, escapeHtml } from '@/lib/email';
import { CONTACT_EMAIL } from '@/lib/site';
import { clientIp, field, isBot, rateLimited, validEmail } from '@/lib/form-guard';

// "Join the network" (replaces the SSA Collective Google Form). Stores the
// signup in network_signups (migration 016) and emails the team. Joining is
// opt-in and asks nothing of a chapter in return.
const ROLES = new Set(['board', 'member', 'starting', 'other']);

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (isBot(body)) return NextResponse.json({ ok: true });
  if (rateLimited('join-network', clientIp(req))) {
    return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
  }

  const name = field(body.name, 120);
  const email = field(body.email, 254)?.toLowerCase() ?? null;
  const school = field(body.school, 160);
  const ssaName = field(body.ssaName, 160);
  const role = ROLES.has(String(body.role)) ? String(body.role) : 'member';
  const message = field(body.message, 2000);
  const source = field(body.source, 40);

  if (!name || !school || !validEmail(email)) {
    return NextResponse.json({ error: 'Name, school and a valid email are required.' }, { status: 400 });
  }

  const { error } = await supabaseAdmin()
    .from('network_signups')
    .insert({ name, email, school, ssa_name: ssaName, role, message, source });

  if (error) {
    console.error('[join-network] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not submit. Please try again.' }, { status: 500 });
  }

  // Best effort: the signup is already stored, so a mail failure doesn't fail it.
  const roleLabel = { board: 'SSA board member', member: 'SSA member', starting: 'Starting an SSA', other: 'Other' }[role];
  await sendEmail({
    to: CONTACT_EMAIL,
    subject: `Network signup: ${school}`,
    replyTo: email,
    html: `
      <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1B2430">
        <h2 style="color:#0A2A47">New network signup</h2>
        <p><strong>${escapeHtml(name)}</strong> (${escapeHtml(roleLabel ?? role)}) from <strong>${escapeHtml(school)}</strong>.</p>
        <table style="font-size:14px;line-height:1.7">
          <tr><td style="color:#5A6573;padding-right:12px">Email</td><td>${escapeHtml(email)}</td></tr>
          <tr><td style="color:#5A6573;padding-right:12px">SSA</td><td>${escapeHtml(ssaName || '—')}</td></tr>
          <tr><td style="color:#5A6573;padding-right:12px;vertical-align:top">Note</td><td>${escapeHtml(message || '—').replace(/\n/g, '<br>')}</td></tr>
        </table>
        <p style="font-size:12px;color:#5A6573;margin-top:20px">See all signups in the portal: Signups.</p>
      </div>`,
  }).catch(() => {});

  return NextResponse.json({ ok: true });
}
