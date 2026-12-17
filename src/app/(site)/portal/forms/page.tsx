import Link from 'next/link';
import { redirect } from 'next/navigation';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import NewFormButton from '@/components/portal/forms/NewFormButton';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { isFormOpen } from '@/lib/forms';

const STATUS_TONE = { open: 'good', draft: 'neutral', closed: 'warn' } as const;

function SetupCheck() {
  // Booleans only: never render the values.
  const checks = [
    { label: 'Database (Supabase service key)', ok: !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY, why: 'Needed to save any response.' },
    { label: 'Payments (Stripe secret key)', ok: !!process.env.STRIPE_SECRET_KEY, why: 'Without it, paid forms still save, and respondents are told you will follow up about payment.' },
    { label: 'Payment confirmations (Stripe webhook secret)', ok: !!process.env.STRIPE_WEBHOOK_SECRET, why: 'Marks registrations as paid once Stripe confirms.' },
    { label: 'Emails (Mailchimp Transactional key)', ok: !!process.env.MAILCHIMP_API_KEY, why: 'Confirmation and new-response emails. Without it they are skipped.' },
  ];
  const allOk = checks.every((c) => c.ok);
  return (
    <Panel title={allOk ? 'Setup: everything is connected' : 'Setup check'} className="mt-6">
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${c.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              {c.ok ? '✓' : '!'}
            </span>
            <span>
              <span className="font-semibold text-teal-ink">{c.label}</span>
              {!c.ok && <span className="block text-xs text-teal-soft">{c.why} Add it in Vercel → Settings → Environment Variables.</span>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default async function FormsPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');

  const db = portalDb();
  const { data: forms, error } = await safeQuery(
    db.from('forms').select('id, slug, title, status, closes_at, event_slug, updated_at').order('updated_at', { ascending: false })
  );
  const counts = await Promise.all(
    forms.map(async (f: any) => {
      const { count } = await db.from('form_responses').select('id', { count: 'exact', head: true }).eq('form_id', f.id);
      return count ?? 0;
    })
  );

  return (
    <>
      <PageHeader
        eyebrow="Forms"
        title="Forms & registrations"
        description="Build forms, open or close them, and see every response. Replaces Typeform. Each form gets a link at /f/<link-name>, and can also be embedded on a page."
        actions={<NewFormButton />}
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <SetupCheck />
      <Panel className="mt-6" title={`${forms.length} forms`}>
        {!forms.length ? (
          <EmptyState title="No forms yet" body="Create your first form. It starts as a private draft until you open it." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {forms.map((f: any, i: number) => {
              const live = isFormOpen(f);
              const status = f.status === 'open' && !live ? 'closed' : f.status;
              return (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/portal/forms/${f.id}`} className="font-semibold text-teal hover:underline">
                      {f.title}
                    </Link>
                    <p className="text-xs text-teal-soft">
                      /f/{f.slug}
                      {f.event_slug ? ` · registration for ${f.event_slug}` : ''}
                      {f.closes_at ? ` · closes ${fmtDate(f.closes_at)}` : ''} · edited {fmtDate(f.updated_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={STATUS_TONE[status as keyof typeof STATUS_TONE] ?? 'neutral'}>{status}</Badge>
                    <Link href={`/portal/forms/${f.id}/responses`} className="text-sm font-semibold text-teal hover:underline">
                      {counts[i]} {counts[i] === 1 ? 'response' : 'responses'}
                    </Link>
                    <NewFormButton fromId={f.id} label="Duplicate" variant="link" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
