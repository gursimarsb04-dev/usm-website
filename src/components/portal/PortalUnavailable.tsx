import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import type { PortalContext } from '@/lib/portal';

export default function PortalUnavailable({ state }: { state: Exclude<PortalContext, { status: 'ok' }> }) {
  if (state.status === 'no-env') {
    return (
      <div className="mx-auto max-w-lg px-5 py-16">
        <EmptyState
          title="Portal not configured"
          body="Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable sign-in. Until then, public pages still work."
          actionLabel="Back to the site"
          actionHref="/"
        />
      </div>
    );
  }
  if (state.status === 'no-auth') {
    return (
      <div className="mx-auto max-w-lg px-5 py-16">
        <EmptyState
          title="Sign in to continue"
          body="Use the magic link or email code sent to your invited address."
          actionLabel="Sign in"
          actionHref="/login?next=/portal"
        />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-lg px-5 py-16">
      <EmptyState
        title="No portal access"
        body={state.reason}
        actionLabel="Public site"
        actionHref="/"
      />
      <p className="mt-4 text-center text-sm text-teal-soft">
        Need an invite? Email <Link className="underline" href="mailto:contact@unitedsikhmovement.org">contact@unitedsikhmovement.org</Link>
      </p>
    </div>
  );
}
