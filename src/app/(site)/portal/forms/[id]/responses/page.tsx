import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import { okPortal, portalDb } from '@/lib/portal';
import { answerToText, OTHER_PREFIX, type Question } from '@/lib/forms';
import { formatPrice } from '@/lib/events-catalog';

const PAGE = 100;
const PAY_TONE = { paid: 'good', free: 'neutral', pending: 'warn', canceled: 'bad' } as const;

function show(v: unknown) {
  return answerToText(v as any).split(OTHER_PREFIX).join('');
}

export default async function ResponsesPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { q?: string; payment?: string; page?: string };
}) {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const db = portalDb();

  const { data: form } = await db.from('forms').select('id, slug, title, questions, event_slug').eq('id', params.id).maybeSingle();
  if (!form) notFound();
  const questions = ((form.questions ?? []) as Question[]).filter((q) => q.type !== 'statement');

  const q = (searchParams?.q ?? '').trim().slice(0, 100);
  const payment = searchParams?.payment ?? '';
  const page = Math.max(0, parseInt(searchParams?.page ?? '0', 10) || 0);

  const regJoin = payment ? 'registration:registrations!inner(payment_status, price_cents, currency, ticket_tier, discount_code)' : 'registration:registrations(payment_status, price_cents, currency, ticket_tier, discount_code)';
  let query = db
    .from('form_responses')
    .select(`id, created_at, name, email, answers, question_labels, ${regJoin}`, { count: 'exact' })
    .eq('form_id', form.id)
    .order('created_at', { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1);
  if (q) {
    const safe = q.replace(/[%_,()*\\]/g, ' ');
    query = query.or(`name.ilike.%${safe}%,email.ilike.%${safe}%`);
  }
  if (payment) query = query.eq('registration.payment_status', payment);
  const { data: rows, count, error } = await query;

  // Headline numbers (unfiltered).
  const { count: total } = await db.from('form_responses').select('id', { count: 'exact', head: true }).eq('form_id', form.id);
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { count: week } = await db.from('form_responses').select('id', { count: 'exact', head: true }).eq('form_id', form.id).gte('created_at', since);

  const listCols = questions.filter((x) => !['name', 'email'].includes(x.mapTo ?? '') && x.type !== 'consent').slice(0, 3);
  const qs = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(payment ? { payment } : {}), ...patch });
    for (const [k, v] of Array.from(p.entries())) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  const filterLink = 'rounded-full px-3 py-1 text-xs font-semibold';

  return (
    <>
      <PageHeader
        eyebrow="Responses"
        title={form.title}
        description={`${total ?? 0} total · ${week ?? 0} in the last 7 days`}
        actions={
          <div className="flex items-center gap-3">
            <Link href={`/portal/forms/${form.id}`} className="text-sm font-semibold text-teal-soft hover:text-gold-deep">
              Edit form
            </Link>
            <a href={`/api/portal/forms/${form.id}/export`} className="rounded-full bg-teal px-4 py-2 text-sm font-semibold text-white">
              Download CSV
            </a>
          </div>
        }
      />

      <form className="flex flex-wrap items-center gap-2" action="">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name or email"
          className="w-64 rounded-full border border-teal/20 bg-white px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30"
        />
        {payment && <input type="hidden" name="payment" value={payment} />}
        <button className="rounded-full border border-teal/20 px-4 py-2 text-sm font-semibold text-teal">Search</button>
        {form.event_slug && (
          <div className="ml-auto flex gap-1">
            {['', 'paid', 'pending', 'free'].map((p) => (
              <Link key={p || 'all'} href={`/portal/forms/${form.id}/responses${qs({ payment: p, page: '' })}`} className={`${filterLink} ${payment === p ? 'bg-teal text-white' : 'bg-mist text-teal'}`}>
                {p || 'All'}
              </Link>
            ))}
          </div>
        )}
      </form>

      {error && <p className="mt-4 text-sm text-amber-800">{error.message}</p>}

      <Panel className="mt-6" title={`${count ?? 0} ${q || payment ? 'matching ' : ''}${count === 1 ? 'response' : 'responses'}`}>
        {!rows?.length ? (
          <EmptyState title="No responses yet" body={q || payment ? 'Nothing matches that search.' : 'Responses show up here the moment someone submits.'} />
        ) : (
          <ul className="divide-y divide-teal/10">
            {rows.map((r: any) => {
              const reg = Array.isArray(r.registration) ? r.registration[0] : r.registration;
              const answered = Object.keys(r.answers ?? {});
              const extra = answered.filter((id) => !questions.some((x) => x.id === id));
              return (
                <li key={r.id}>
                  <details className="group py-3">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="w-40 shrink-0 text-xs text-teal-soft">
                        {new Date(r.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-teal-ink">{r.name || 'Anonymous'}</span>
                        {r.email && <span className="ml-2 text-sm text-teal-soft">{r.email}</span>}
                        <span className="block truncate text-xs text-teal-ink/60">
                          {listCols.map((c) => show(r.answers?.[c.id])).filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {reg && (
                        <span className="flex items-center gap-2 text-xs">
                          <Badge tone={PAY_TONE[reg.payment_status as keyof typeof PAY_TONE] ?? 'neutral'}>{reg.payment_status}</Badge>
                          <span className="text-teal-soft">{formatPrice(reg.price_cents, reg.currency)}</span>
                        </span>
                      )}
                      <span className="text-xs text-teal-soft group-open:rotate-90" aria-hidden>
                        ›
                      </span>
                    </summary>
                    <dl className="mt-3 grid gap-x-6 gap-y-2 rounded-xl bg-sand/60 p-4 text-sm sm:grid-cols-2">
                      {questions
                        .filter((x) => r.answers?.[x.id] !== undefined)
                        .map((x) => (
                          <div key={x.id}>
                            <dt className="text-xs text-teal-soft">{x.label}</dt>
                            <dd className="whitespace-pre-wrap break-words font-medium text-teal-ink">{show(r.answers[x.id])}</dd>
                          </div>
                        ))}
                      {extra.map((id) => (
                        <div key={id}>
                          <dt className="text-xs text-teal-soft">{r.question_labels?.[id] ?? id} (removed question)</dt>
                          <dd className="whitespace-pre-wrap break-words font-medium text-teal-ink">{show(r.answers[id])}</dd>
                        </div>
                      ))}
                      {reg && (
                        <div>
                          <dt className="text-xs text-teal-soft">Ticket</dt>
                          <dd className="font-medium text-teal-ink">
                            {reg.ticket_tier ?? 'standard'}
                            {reg.discount_code ? ` · code ${reg.discount_code}` : ''}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        {(count ?? 0) > PAGE && (
          <div className="mt-4 flex justify-between text-sm">
            {page > 0 ? <Link href={`/portal/forms/${form.id}/responses${qs({ page: String(page - 1) })}`} className="font-semibold text-teal">← Newer</Link> : <span />}
            {(page + 1) * PAGE < (count ?? 0) && (
              <Link href={`/portal/forms/${form.id}/responses${qs({ page: String(page + 1) })}`} className="font-semibold text-teal">
                Older →
              </Link>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}
