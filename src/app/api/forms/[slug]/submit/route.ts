import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getCatalogEvent } from '@/lib/events-catalog';
import { CONTACT_EMAIL } from '@/lib/site';
import { isFormOpen, validateSubmission, type Answers } from '@/lib/forms';
import { getFormBySlug, mapAnswers, sendFormEmails } from '@/lib/forms-server';
import { createRegistration, requestOrigin, safeReturnPath, supabaseAdminConfigured } from '@/lib/registration';

// POST /api/forms/:slug/submit
// Body: { answers: Record<questionId, value>, company?: string (honeypot), returnPath?: string }
//
// Every answer is re-validated here against the stored form definition, the
// same rules the browser applied (src/lib/forms.ts). If the form is linked to
// a catalog event, a `registrations` row is created and paid events go to
// Stripe Checkout through the shared createRegistration() pricing path.

// Best-effort per-instance throttle. The per-email DB check below is the
// one that holds across serverless instances.
const recent = new Map<string, number[]>();
function throttled(key: string, limit = 8, windowMs = 10 * 60_000) {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  recent.set(key, hits);
  if (recent.size > 5000) recent.clear();
  return hits.length > limit;
}

export async function POST(req: Request, { params }: { params: { slug: string } }) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // Honeypot: real people never see or fill this field. Pretend success.
  if (typeof body?.company === 'string' && body.company.trim()) {
    return NextResponse.json({ ok: true });
  }

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (throttled(`${params.slug}:${ip}`)) {
    return NextResponse.json({ error: 'Too many submissions. Please wait a few minutes and try again.' }, { status: 429 });
  }

  if (!supabaseAdminConfigured()) {
    return NextResponse.json(
      { error: `This form isn't available right now. Please email ${CONTACT_EMAIL}.` },
      { status: 503 }
    );
  }

  const form = await getFormBySlug(params.slug);
  if (!form) return NextResponse.json({ error: 'Form not found.' }, { status: 404 });
  if (!isFormOpen(form)) {
    return NextResponse.json({ error: 'This form is closed and no longer accepting responses.' }, { status: 409 });
  }

  const raw: Answers = body?.answers && typeof body.answers === 'object' ? body.answers : {};
  const checked = validateSubmission(form.questions, raw);
  if (!checked.ok) {
    // The form was edited after this person loaded it: ask them to reload
    // (their answers are kept in the browser) instead of flagging questions
    // they have never seen.
    if (typeof body?.version === 'string' && form.updated_at && body.version !== form.updated_at) {
      return NextResponse.json(
        { error: 'This form was updated while you were filling it in. Reload the page to continue. Your answers are kept.', reload: true },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Please fix the highlighted answers.', fieldErrors: checked.errors }, { status: 400 });
  }
  const answers = checked.answers;
  const mapped = mapAnswers(form.questions, answers);
  const sb = supabaseAdmin();

  // Per-email throttle that survives across instances.
  if (mapped.email) {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count } = await sb
      .from('form_responses')
      .select('id', { count: 'exact', head: true })
      .eq('form_id', form.id)
      .eq('email', mapped.email.toLowerCase())
      .gte('created_at', since);
    if ((count ?? 0) >= 3) {
      return NextResponse.json(
        { error: 'We already have a few responses from this email. Please wait a few minutes before trying again.' },
        { status: 429 }
      );
    }
  }

  // Linked event → registration (+ payment).
  let registrationId: string | null = null;
  let redirectUrl: string | null = null;
  let paymentNote: string | null = null;
  if (form.event_slug) {
    const event = getCatalogEvent(form.event_slug);
    if (!event) {
      console.error(`[forms] ${form.slug} links to unknown event ${form.event_slug}`);
      return NextResponse.json({ error: `Registration is misconfigured. Please email ${CONTACT_EMAIL}.` }, { status: 500 });
    }
    if (!mapped.name || !mapped.email) {
      console.error(`[forms] ${form.slug} is linked to an event but has no name/email question mapped`);
      return NextResponse.json({ error: `Registration is misconfigured. Please email ${CONTACT_EMAIL}.` }, { status: 500 });
    }
    const result = await createRegistration({
      event,
      name: mapped.name,
      email: mapped.email?.toLowerCase() ?? null,
      phone: mapped.phone,
      promoCode: mapped.promoCode,
      registration: mapped.registration,
      extra: { form_slug: form.slug, answers },
      stripeMetadata: { form_slug: form.slug },
      origin: requestOrigin(req),
      cancelPath: safeReturnPath(body?.returnPath, `/f/${form.slug}`),
      allowDeferredPayment: true,
    });
    if (result.kind === 'error' && !result.registrationId) {
      // Nothing was saved (bad discount code, sold out, …): let them fix and retry.
      const fieldErrors: Record<string, string> = {};
      const promoQ = form.questions.find((q) => q.mapTo === 'promoCode');
      if (result.status === 400 && promoQ) fieldErrors[promoQ.id] = result.error;
      return NextResponse.json({ error: result.error, fieldErrors }, { status: result.status });
    }
    registrationId = result.registrationId ?? null;
    if (result.kind === 'checkout') redirectUrl = result.url;
    if (result.kind === 'payment_deferred') {
      paymentNote = `Your spot is saved. Online payment (${result.amount}) isn't set up yet, so our team will email you about how to pay.`;
    }
    if (result.kind === 'error') {
      // Saved, but checkout couldn't start. Keep the response and tell them.
      paymentNote = `Your registration is saved, but payment couldn't be started. Our team will follow up by email.`;
    }
  }

  const { data: saved, error } = await sb
    .from('form_responses')
    .insert({
      form_id: form.id,
      answers,
      name: mapped.name,
      email: mapped.email?.toLowerCase() ?? null,
      registration_id: registrationId,
      question_labels: Object.fromEntries(form.questions.map((q) => [q.id, q.label])),
      user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
      referrer: req.headers.get('referer')?.slice(0, 300) ?? null,
    })
    .select('id')
    .single();
  if (error || !saved) {
    console.error('[forms] response insert failed', error);
    if (!registrationId) {
      return NextResponse.json({ error: 'Could not save your response. Please try again.' }, { status: 500 });
    }
    // The registration itself is saved; don't block payment over the copy.
  }

  // Paid checkout: Stripe sends the receipt, so only the team is notified now.
  await sendFormEmails({
    form: redirectUrl ? { ...form, settings: { ...form.settings, sendConfirmation: false } } : form,
    answers,
    name: mapped.name,
    email: mapped.email,
    responseId: saved?.id ?? '',
    paymentNote: redirectUrl ? 'Sent to Stripe checkout (payment pending until completed).' : paymentNote,
  });

  return NextResponse.json({
    ok: true,
    redirect: redirectUrl,
    note: paymentNote,
  });
}
