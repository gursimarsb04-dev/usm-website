import Link from 'next/link';
import { notFound } from 'next/navigation';
import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import DataNotice from '@/components/dashboard/DataNotice';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import {
  DRAFT_ZERO_CHECKLIST,
  GRANT_STAGES,
  dashboardDb,
  fmtDate,
  fmtMoney,
  grantTitle,
  loadOwnerNames,
  okContext,
  safe,
  type Grant,
} from '@/lib/dashboard';

const isUuid = (s: string) => /^[0-9a-f-]{32,36}$/i.test(s);

function ExternalLink({ href, label }: { href: string | null; label: string }) {
  if (!href) return <>—</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal underline decoration-gold decoration-2 underline-offset-4 hover:text-gold-deep">
      {label}
    </a>
  );
}

export default async function GrantDetailPage({ params }: { params: { id: string } }) {
  const ctx = await okContext();
  if (!ctx) return null;
  if (!isUuid(params.id)) notFound();

  const res = await safe<Grant>(dashboardDb().from('grants').select('*').eq('id', params.id).limit(1));
  if (res.error) {
    return (
      <>
        <PageHeader eyebrow="Grants" title="Grant" />
        <DataNotice errors={[res.error]} what="grant" />
        <EmptyState title="Grant unavailable" actionLabel="Back to grants" actionHref="/dashboard/grants" />
      </>
    );
  }
  const grant = res.data[0];
  if (!grant) notFound();
  if (ctx.role === 'sevadaar' && grant.owner_id !== ctx.userId) {
    return (
      <EmptyState
        title="Not your grant"
        body="Sevadaars can only open grants they own."
        actionLabel="Back to my grants"
        actionHref="/dashboard/grants"
      />
    );
  }

  const owners = await loadOwnerNames([grant.owner_id]);
  const stage = GRANT_STAGES.find(s => s.key === grant.stage);
  const checklistItems = Array.isArray(grant.draft_zero_checklist) ? grant.draft_zero_checklist : [];
  const doneByLabel = new Map(
    checklistItems.map((c) => [c.item?.toLowerCase?.() ?? '', Boolean(c.done)]),
  );
  const done = DRAFT_ZERO_CHECKLIST.filter((i) => doneByLabel.get(i.label.toLowerCase()) || doneByLabel.get(i.key)).length;

  const facts: [string, React.ReactNode][] = [
    ['Funder', grant.funder ?? '—'],
    ['Amount', fmtMoney(grant.amount)],
    ['Deadline', fmtDate(grant.deadline)],
    ['Platform', <ExternalLink key="p" href={grant.platform_url} label="Open application portal" />],
    ['Owner', grant.owner_id ? owners.get(grant.owner_id) ?? '—' : 'Unassigned'],
    ['Google Doc', <ExternalLink key="d" href={grant.doc_link} label="Open document" />],
    ['Decision date', fmtDate(grant.decision_date)],
    ['Report due', fmtDate(grant.report_due)],
  ];

  return (
    <>
      <Link href="/dashboard/grants" className="text-xs font-semibold text-teal-soft hover:text-gold-deep">
        ← All grants
      </Link>
      <div className="mt-3" />
      <PageHeader
        eyebrow="Grant"
        title={grantTitle(grant)}
        actions={stage ? <Badge tone="gold">{stage.label}</Badge> : undefined}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Details" className="lg:col-span-2">
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-semibold uppercase tracking-wider text-teal-soft">{k}</dt>
                <dd className="mt-0.5 text-sm">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 border-t border-teal/10 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-soft">Notes</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{grant.notes || '—'}</p>
          </div>
        </Panel>

        <Panel title={`Draft Zero checklist (${done}/${DRAFT_ZERO_CHECKLIST.length})`}>
          <ul className="space-y-2.5">
            {DRAFT_ZERO_CHECKLIST.map((item) => {
              const ok =
                doneByLabel.get(item.label.toLowerCase()) ||
                doneByLabel.get(item.key) ||
                false;
              return (
                <li key={item.key} className="flex items-start gap-2.5 text-sm">
                  <span
                    aria-hidden
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                      ok ? 'border-teal bg-teal text-white' : 'border-teal/40 bg-white'
                    }`}
                  >
                    {ok ? '✓' : ''}
                  </span>
                  <span className={ok ? 'text-teal-ink/60 line-through' : ''}>
                    {item.label}
                    <span className="sr-only">{ok ? ' (done)' : ' (not done)'}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}
