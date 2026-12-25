// Email code sign-in rules, kept apart from the form so they can be tested.

// Supabase lets a project choose 6 to 10 digits. USM's is set to 8; older emails may still hold 6.
export const CODE_MIN = 6;
export const CODE_MAX = 8;

/** Keeps the digits of a typed or pasted code ("1234 5678" works). */
export const codeDigits = (v: string) => v.replace(/\D/g, '').slice(0, CODE_MAX);

/** What to tell someone when the sign-in email could not be sent. */
export function sendErrorMessage(error: { message: string; status?: number; code?: string }): string {
  if (/signups? not allowed|not found/i.test(error.message)) {
    return "We couldn't find an account for that email. Contact your USM coordinator to be invited.";
  }
  // Asking twice within a minute gets the same 429 code, with the wait in the message.
  const wait = /after (\d+) seconds?/i.exec(error.message)?.[1];
  if (wait) return `An email was just sent. Wait ${wait} seconds before asking for another.`;
  if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
    return 'Too many sign-in emails this hour, try again later. A code you already received may still work.';
  }
  return 'Something went wrong sending your link. Please try again in a moment.';
}
