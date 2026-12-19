// Client-side GA4 / Google Ads event tracking (Ad Grants requires conversion
// tracking, and Smart Bidding optimizes toward these events).
// Every call no-ops when gtag isn't loaded (blocked by the visitor's browser,
// or during local dev without the tag) — tracking must never break a form.
//
// NEXT_PUBLIC_* must be read via static `process.env.NEXT_PUBLIC_…` identifiers
// (not dynamic object lookup) so Next.js inlines them into the client bundle
// at build time. Module-scope constants keep that reliable.
declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
  }
}

const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID;
const GOOGLE_ADS_SIGNUP_LABEL = process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_LABEL;

export function track(event: string, params: Record<string, string | number | undefined> = {}) {
  if (typeof window === 'undefined' || !window.gtag) return;
  // Beacon transport so outbound-link events survive the page unloading.
  window.gtag('event', event, { ...params, transport_type: 'beacon' });
}

/**
 * Newsletter form success (footer, /contact, blog posts).
 * Fires one primary GA4 event (`newsletter_signup`) plus a native Google Ads
 * conversion when Ads ID + label are configured. Do not also fire GA4 `sign_up`
 * — that double-counts the same action when Ads imports both events.
 */
export function trackSignup(source: string) {
  track('newsletter_signup', { form_location: source });
  if (GOOGLE_ADS_ID && GOOGLE_ADS_SIGNUP_LABEL && typeof window !== 'undefined' && window.gtag) {
    window.gtag('event', 'conversion', {
      send_to: `${GOOGLE_ADS_ID}/${GOOGLE_ADS_SIGNUP_LABEL}`,
    });
  }
}

/**
 * A native form signup other than the newsletter: "Join the network"
 * (`join_network`) and program sign-ups (`program_signup`). One GA4 event plus
 * the same Google Ads signup conversion as trackSignup.
 */
export function trackFormSignup(event: 'join_network' | 'program_signup', params: Record<string, string> = {}) {
  track(event, params);
  if (GOOGLE_ADS_ID && GOOGLE_ADS_SIGNUP_LABEL && typeof window !== 'undefined' && window.gtag) {
    window.gtag('event', 'conversion', {
      send_to: `${GOOGLE_ADS_ID}/${GOOGLE_ADS_SIGNUP_LABEL}`,
    });
  }
}
