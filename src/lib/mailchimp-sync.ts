// Stub: Mailchimp audience sync.
//
// The real sync (subscriber export, segment/tag reconciliation, unsubscribe
// webhooks) belongs in the sibling `usm-website-backend` repo, which owns the
// scheduled jobs and the Mailchimp admin credentials. This module is the
// website-side contract so the dashboard can show status without importing
// any of that.
//
// Single-signup pushes already exist in src/lib/mailchimp.ts (addToMailchimp).

export type MailchimpSyncStatus = {
  configured: boolean;
  lastSyncedAt: string | null;
  note: string;
};

export async function getMailchimpSyncStatus(): Promise<MailchimpSyncStatus> {
  const configured = Boolean(process.env.MAILCHIMP_MARKETING_API_KEY && process.env.MAILCHIMP_AUDIENCE_ID);
  return {
    configured,
    lastSyncedAt: null,
    note: configured
      ? 'Mailchimp keys are set on the website. Full audience sync runs in usm-website-backend (not wired to this dashboard yet).'
      : 'Mailchimp keys are not set. Full audience sync is implemented in usm-website-backend.',
  };
}

/** Trigger a full sync. Not implemented here; see usm-website-backend. */
export async function syncSubscribersToMailchimp(): Promise<{ ok: false; error: string }> {
  return { ok: false, error: 'Not implemented in this repo. Run the sync from usm-website-backend.' };
}
