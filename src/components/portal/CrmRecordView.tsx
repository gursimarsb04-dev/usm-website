import Link from 'next/link';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import ActivityList from './ActivityList';
import { LinkForm, NoteForm, PrivateForm, RecordForm, UnlinkButton } from './CrmForms';
import { fmtDate, fmtMoney } from '@/lib/dashboard';
import { BASE_PATH, daysSince, label, PIPELINE_STAGES, type RecordType } from '@/lib/crm';
import { HREF, linkTargets, loadRecord, loadStaff } from '@/lib/crm-data';
import { todayET } from '@/lib/work';
import { loadNames } from '@/lib/work-data';
import { portalDb } from '@/lib/portal';

/** The cached summary (027 record_summaries); RLS returns it only to people who can see the record. */
async function loadSummary(type: RecordType, id: string): Promise<{ summary: string; generated_at: string; stale: boolean } | null> {
  try {
    const { data } = await portalDb().from('record_summaries').select('summary, generated_at, stale')
      .eq('subject_type', type).eq('subject_id', id).maybeSingle();
    return data?.summary ? data : null;
  } catch {
    return null;
  }
}

export default async function CrmRecordView({
  type, data, isDirector, userId,
}: { type: RecordType; data: NonNullable<Awaited<ReturnType<typeof loadRecord>>>; isDirector: boolean; userId: string }) {
  const { rec, name, links, names, activity, priv, grants, gifts } = data;
  const today = todayET();
  const [staff, targets, actors, summary] = await Promise.all([
    loadStaff(),
    linkTargets(type, rec.id),
    loadNames(activity.map((a) => a.actor_id)),
    loadSummary(type, rec.id),
  ]);
  const ownerName = staff.find((s) => s.id === rec.owner_id)?.name;
  const canSeePrivate = isDirector || rec.owner_id === userId;
  const since = daysSince(rec.last_contact_on, today);
  const overdue = rec.next_step_due && rec.next_step_due < today;
  const stage = PIPELINE_STAGES.find((s) => s.key === rec.pipeline_stage)?.label;

  // "What we know": facts already in the system about this record, nothing generated.
  const facts: string[] = [];
  facts.push(`${label(rec.kind)}${ownerName ? `, owned by ${ownerName}` : ', no owner yet'}.`);
  facts.push(since === null ? 'No contact logged yet.' : `Last contact ${fmtDate(rec.last_contact_on)} (${since} day${since === 1 ? '' : 's'} ago).`);
  if (rec.next_step) facts.push(`Next step: ${rec.next_step}${rec.next_step_due ? `, due ${fmtDate(rec.next_step_due)}` : ''}.`);
  if (stage) facts.push(`Pipeline: ${stage}.`);
  if (grants.length) {
    const awarded = grants.filter((g) => ['awarded', 'reporting_due'].includes(g.stage));
    facts.push(`${grants.length} grant${grants.length === 1 ? '' : 's'} on file${awarded.length ? `, ${awarded.length} awarded` : ''}.`);
  }
  if (gifts) facts.push(`${gifts.count} gift${gifts.count === 1 ? '' : 's'} totalling ${fmtMoney(gifts.total)}, most recent ${fmtDate(gifts.last)}.`);
  const linkCount = links.length;
  if (linkCount) facts.push(`${linkCount} linked record${linkCount === 1 ? '' : 's'}.`);
  if (activity.length) facts.push(`${activity.length} timeline entr${activity.length === 1 ? 'y' : 'ies'}.`);

  return (
    <>
      <PageHeader
        eyebrow={type === 'person' ? 'Person' : 'Organization'}
        title={name}
        actions={<Link href={BASE_PATH[type]} className="text-xs font-semibold text-teal underline">All {type === 'person' ? 'people' : 'organizations'}</Link>}
      />
      <div className="mb-6 flex flex-wrap gap-2">
        <Badge>{label(rec.kind)}</Badge>
        {stage && <Badge tone="gold">{stage}</Badge>}
        {rec.sensitivity === 'director' && <Badge tone="warn">Directors only</Badge>}
        {overdue && <Badge tone="bad">Next step overdue</Badge>}
        {(rec.tags ?? []).map((t: string) => <Badge key={t}>#{t}</Badge>)}
        {rec.website && <a href={rec.website} className="text-xs text-teal underline" rel="noopener noreferrer" target="_blank">{rec.website}</a>}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="What we know">
            <ul className="space-y-1 text-sm text-teal-ink">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
            {summary && (
              <div className="mt-3 rounded-xl bg-mist/60 p-3">
                <p className="text-sm text-teal-ink">{summary.summary}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Summary written {fmtDate(summary.generated_at)} from this record&apos;s own details and timeline{summary.stale ? ' · being refreshed' : ''}. Check it against the facts above.
                </p>
              </div>
            )}
            {rec.notes && <p className="mt-3 whitespace-pre-wrap border-t border-teal/10 pt-3 text-sm text-teal-soft">{rec.notes}</p>}
          </Panel>
          <Panel title="Timeline">
            <NoteForm type={type} id={rec.id} />
            <div className="mt-4"><ActivityList rows={activity} people={actors} /></div>
          </Panel>
          <Panel title="Details">
            <RecordForm type={type} people={staff} isDirector={isDirector} values={{ ...rec, name } as any} />
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Linked records">
            {!links.length ? <p className="text-sm text-teal-soft">No links yet.</p> : (
              <ul className="space-y-1.5 text-sm">
                {links.map((l) => {
                  const outgoing = l.from_type === type && l.from_id === rec.id;
                  const otherType = outgoing ? l.to_type : l.from_type;
                  const otherId = outgoing ? l.to_id : l.from_id;
                  const otherName = names[`${otherType}:${otherId}`] ?? 'hidden record';
                  return (
                    <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-2">
                      <span>
                        <span className="text-teal-soft">{outgoing ? label(l.kind) : `${label(l.kind)} (from)`}</span>{' '}
                        <Link href={HREF[otherType]?.(otherId) ?? '#'} className="font-semibold text-teal hover:underline">{otherName}</Link>
                      </span>
                      {(isDirector || l.created_by === userId) && <UnlinkButton id={l.id} />}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-4 border-t border-teal/10 pt-4"><LinkForm fromType={type} fromId={rec.id} targets={targets} /></div>
          </Panel>
          {grants.length > 0 && (
            <Panel title="Grants">
              <ul className="space-y-1.5 text-sm">
                {grants.map((g) => (
                  <li key={g.id} className="flex justify-between gap-2">
                    <Link href={`/portal/grants/${g.id}`} className="text-teal hover:underline">{g.title}</Link>
                    <span className="text-teal-soft">{label(g.stage)}{g.amount ? ` · ${fmtMoney(g.amount)}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {type === 'person' && (
            <Panel title="Contact details (private)">
              {canSeePrivate ? (
                <PrivateForm id={rec.id} values={priv} />
              ) : (
                <p className="text-sm text-teal-soft">Only directors and the record owner{ownerName ? ` (${ownerName})` : ''} can see contact details.</p>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
