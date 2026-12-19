import { NextResponse } from 'next/server';
import { getCatalogEvent } from '@/lib/events-catalog';
import { createRegistration, requestOrigin, safeReturnPath } from '@/lib/registration';

// POST /api/register
// Body: { slug, name, email, phone?, quantity, registration?, promoCode?, extra? }
// Used by the simple /events/[slug]/register form. Pricing, the
// `registrations` insert and Stripe Checkout live in src/lib/registration.ts,
// shared with the native forms submit route (/api/forms/[slug]/submit).
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const { slug, name, email, phone, returnPath, extra, registration, promoCode } = body ?? {};

  if (!slug || typeof name !== 'string' || !name.trim() || typeof email !== 'string') {
    return NextResponse.json({ error: 'Name, email, and event are required.' }, { status: 400 });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email.' }, { status: 400 });
  }

  const event = getCatalogEvent(slug);
  if (!event) {
    return NextResponse.json({ error: 'Unknown event.' }, { status: 404 });
  }

  // Optional per-event custom fields → Stripe metadata (strings only) and
  // registrations.extra. Never trusted to affect price or line items.
  const stripeMetadata: Record<string, string> = {};
  if (extra && typeof extra === 'object') {
    for (const [key, value] of Object.entries(extra)) {
      if (typeof value === 'string') stripeMetadata[key] = value;
    }
  }

  const result = await createRegistration({
    event,
    name: name.trim(),
    email: email.trim(),
    phone: typeof phone === 'string' ? phone : null,
    quantity: parseInt(body?.quantity, 10) || 1,
    promoCode: typeof promoCode === 'string' ? promoCode : null,
    registration: registration && typeof registration === 'object' ? registration : null,
    extra: extra && typeof extra === 'object' ? extra : null,
    stripeMetadata,
    origin: requestOrigin(req),
    cancelPath: safeReturnPath(returnPath, `/events/${slug}/register`),
  });

  switch (result.kind) {
    case 'free':
      return NextResponse.json({ free: true, message: result.message });
    case 'checkout':
      return NextResponse.json({ url: result.url });
    case 'payment_deferred':
      // Not requested by this route; treat like the old "Stripe missing" case.
      return NextResponse.json({ error: 'Online payment is not available yet.' }, { status: 503 });
    case 'error':
      return NextResponse.json({ error: result.error }, { status: result.status });
  }
}
