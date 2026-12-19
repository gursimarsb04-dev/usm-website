// Shared event-registration core: server-side pricing (tiers + discount
// codes), the `registrations` insert, and Stripe Checkout. Used by both
// /api/register (legacy simple form) and /api/forms/[slug]/submit (native
// forms), so there is exactly one place price is decided.
import { getStripe } from './stripe';
import { applyDiscount, formatPrice, resolveDiscount, resolveTier, type CatalogEvent } from './events-catalog';
import { CONTACT_EMAIL } from './site';
import { supabaseAdmin } from './supabase-admin';

export type RegistrationDetails = {
  gender?: string | null;
  birthday?: string | null;
  homeAddress?: string | null;
  studentStatus?: string | null;
  school?: string | null;
  majorProfession?: string | null;
  linkedinUrl?: string | null;
  attendedBefore?: boolean | null;
  dietary?: string[];
  dietaryOther?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  needsHousing?: boolean;
  roommateRequests?: string[];
  resumeUrl?: string | null;
  mediaConsent?: boolean;
  photoConsent?: boolean;
  liabilityAccepted?: boolean;
};

export type RegistrationInput = {
  event: CatalogEvent;
  name: string;
  email: string;
  phone?: string | null;
  quantity?: number;
  promoCode?: string | null;
  registration?: RegistrationDetails | null;
  // Stored in registrations.extra (jsonb, no size limit).
  extra?: Record<string, unknown> | null;
  // Copied into Stripe metadata (strings only, capped to Stripe's limits).
  stripeMetadata?: Record<string, string>;
  origin: string;
  cancelPath: string;
  successPath?: string;
  // Paid event but Stripe isn't configured: keep the registration as
  // 'pending' and report success-with-follow-up instead of a hard error.
  allowDeferredPayment?: boolean;
};

export type RegistrationResult =
  | { kind: 'error'; status: number; error: string; registrationId?: string }
  | { kind: 'free'; registrationId: string; message: string }
  | { kind: 'checkout'; registrationId: string; url: string }
  | { kind: 'payment_deferred'; registrationId: string; amount: string };

const STUDENT_STATUSES = new Set(['undergrad', 'grad', 'alumni']);

export function supabaseAdminConfigured() {
  return !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
}

export async function createRegistration(input: RegistrationInput): Promise<RegistrationResult> {
  const { event, name, email, phone, promoCode } = input;
  const registration = input.registration ?? {};
  const quantity = Math.max(1, Math.min(10, Math.floor(input.quantity ?? 1)));

  if (event.soldOut) return { kind: 'error', status: 409, error: 'This event is sold out.' };

  // Resolve price. Tiered events compute from today's date / housing choice;
  // everything else keeps the flat priceCents behavior.
  let priceCents = event.priceCents;
  let tierId: string | null = null;
  let tierLabel: string | null = null;
  if (event.tiers?.length) {
    const tier = resolveTier(event, { noHousing: registration.needsHousing === false });
    if (!tier) {
      return {
        kind: 'error',
        status: 409,
        error: 'Registration for this event is not currently open. Please check back or contact us.',
      };
    }
    priceCents = tier.priceCents;
    tierId = tier.id;
    tierLabel = tier.label;
  }

  // A non-blank code that doesn't match is rejected outright rather than
  // silently ignored, so a typo doesn't quietly charge full price.
  const discount = resolveDiscount(event, promoCode);
  if (typeof promoCode === 'string' && promoCode.trim() && !discount) {
    return { kind: 'error', status: 400, error: "That discount code isn't valid for this event." };
  }
  if (discount) {
    priceCents = applyDiscount(priceCents, discount);
    tierLabel = tierLabel ? `${tierLabel} — ${discount.label} code` : `${discount.label} code`;
  }

  const isFree = priceCents === 0;

  if (!supabaseAdminConfigured()) {
    console.error('Registration attempted but Supabase env vars are not configured.');
    return {
      kind: 'error',
      status: 503,
      error: `Registration isn't available right now. Please email ${CONTACT_EMAIL} to reserve your spot.`,
    };
  }

  const studentStatus = registration.studentStatus?.trim().toLowerCase() || null;

  // Insert before payment so we keep the attendee's data even if they
  // abandon checkout. Paid rows start 'pending'; the Stripe webhook flips them.
  let registrationId: string;
  try {
    const { data, error } = await supabaseAdmin()
      .from('registrations')
      .insert({
        event_slug: event.slug,
        full_name: name,
        email,
        phone: phone || null,
        gender: registration.gender || null,
        birthday: registration.birthday || null,
        home_address: registration.homeAddress || null,
        student_status: studentStatus && STUDENT_STATUSES.has(studentStatus) ? studentStatus : null,
        school: registration.school || null,
        major_profession: registration.majorProfession || null,
        linkedin_url: registration.linkedinUrl || null,
        attended_before: typeof registration.attendedBefore === 'boolean' ? registration.attendedBefore : null,
        dietary: Array.isArray(registration.dietary) ? registration.dietary : [],
        dietary_other: registration.dietaryOther || null,
        emergency_contact_name: registration.emergencyContactName || null,
        emergency_contact_relation: registration.emergencyContactRelation || null,
        emergency_contact_phone: registration.emergencyContactPhone || null,
        needs_housing: registration.needsHousing ?? false,
        roommate_requests: Array.isArray(registration.roommateRequests) ? registration.roommateRequests : [],
        resume_url: registration.resumeUrl || null,
        media_consent: !!registration.mediaConsent,
        photo_consent: !!registration.photoConsent,
        liability_accepted: !!registration.liabilityAccepted,
        ticket_tier: tierId,
        discount_code: discount?.code ?? null,
        price_cents: priceCents,
        currency: event.currency,
        payment_status: isFree ? 'free' : 'pending',
        extra: input.extra ?? null,
      })
      .select('id')
      .single();
    if (error) throw error;
    registrationId = data.id;
  } catch (err) {
    console.error('Registration insert error:', err);
    return { kind: 'error', status: 500, error: 'Could not save your registration. Please try again.' };
  }

  if (isFree) {
    return { kind: 'free', registrationId, message: `You're registered for ${event.title}. See you there!` };
  }

  const stripe = getStripe();
  // Paid ticket but Stripe isn't configured → never silently register for free.
  if (!stripe) {
    if (input.allowDeferredPayment) {
      return { kind: 'payment_deferred', registrationId, amount: formatPrice(priceCents * quantity, event.currency) };
    }
    return {
      kind: 'error',
      status: 503,
      registrationId,
      error: `Online registration for ${event.title} isn't available just yet. Please email ${CONTACT_EMAIL} to reserve your spot.`,
    };
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: email,
      line_items: [
        {
          quantity,
          price_data: {
            currency: event.currency,
            unit_amount: priceCents,
            product_data: {
              name: tierLabel ? `${event.title} — ${tierLabel}` : `${event.title} — Registration`,
              description: `${event.date} · ${event.location}`,
            },
          },
        },
      ],
      metadata: {
        slug: event.slug,
        registration_id: registrationId,
        attendee_name: name.slice(0, 500),
        attendee_phone: (phone || '').slice(0, 500),
        quantity: String(quantity),
        ...(tierId ? { tier: tierId } : {}),
        ...(discount ? { discount_code: discount.code } : {}),
        ...sanitizeMetadata(input.stripeMetadata),
      },
      success_url: `${input.origin}${input.successPath ?? `/events/register/success?event=${encodeURIComponent(event.slug)}`}`,
      cancel_url: `${input.origin}${input.cancelPath}?canceled=1`,
    });

    // Best-effort backfill: registration_id in metadata is already enough
    // for the webhook, so this must never block returning the payment URL.
    try {
      await supabaseAdmin().from('registrations').update({ stripe_session_id: session.id }).eq('id', registrationId);
    } catch (err) {
      console.error('Failed to backfill stripe_session_id (non-fatal):', err);
    }

    if (!session.url) throw new Error('Stripe returned no checkout URL');
    return { kind: 'checkout', registrationId, url: session.url };
  } catch (err) {
    console.error('Stripe checkout error:', err);
    return {
      kind: 'error',
      status: 500,
      registrationId,
      error: `Payment couldn't be started (${formatPrice(priceCents, event.currency)} ticket). Please try again.`,
    };
  }
}

// Stripe metadata: ≤50 keys, keys ≤40 chars, values ≤500 chars. Leave room
// for the keys set above.
function sanitizeMetadata(meta?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!meta) return out;
  for (const [key, value] of Object.entries(meta).slice(0, 20)) {
    if (typeof value === 'string' && value.trim()) out[key.slice(0, 40)] = value.slice(0, 500);
  }
  return out;
}

/** Same-site relative path only, never a full URL (avoids an open redirect). */
export function safeReturnPath(p: unknown, fallback: string): string {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : fallback;
}

export function requestOrigin(req: Request): string {
  return req.headers.get('origin') || process.env.NEXT_PUBLIC_BASE_URL || new URL(req.url).origin;
}
