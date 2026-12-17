import EmptyState from '@/components/EmptyState';
import type { DashboardContext } from '@/lib/dashboard';

// Friendly explanation for every way the dashboard can fail to load a session.
export default function DashboardUnavailable({
  ctx,
}: {
  ctx: Exclude<DashboardContext, { status: 'ok' }>;
}) {
  if (ctx.status === 'no-env') {
    return (
      <EmptyState
        title="Dashboard isn't connected yet"
        body="Supabase isn't configured for this deployment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, apply the migrations, then sign in with a Director or Sevadaar account."
        actionLabel="Back to public site"
        actionHref="/"
      />
    );
  }
  if (ctx.status === 'no-auth') {
    return (
      <EmptyState
        title="Please log in"
        body="The dashboard is for USM Directors and Sevadaars. Sign in with your USM account (Supabase auth), then come back here."
        actionLabel="Go to portal login"
        actionHref="/portal"
      />
    );
  }
  return (
    <EmptyState
      title="No dashboard access"
      body={`${ctx.reason} Ask a Director to set your profile role to "director" or "sevadaar".`}
      actionLabel="Back to public site"
      actionHref="/"
    />
  );
}
