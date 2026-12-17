import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import DataNotice from '@/components/dashboard/DataNotice';
import DataTable from '@/components/dashboard/DataTable';
import PageHeader from '@/components/dashboard/PageHeader';
import { fmtDate, okContext } from '@/lib/dashboard';
import { loadChapterHealth } from '@/lib/dashboard-chapters';
import { healthTone, type ChapterHealthRow } from '@/lib/ssa-health';

const TONE = { good: 'good', ok: 'warn', low: 'bad', none: 'neutral' } as const;

export default async function ChaptersPage() {
  const ctx = await okContext();
  if (!ctx) return null;
  const { rows, errors } = await loadChapterHealth();

  return (
    <>
      <PageHeader
        eyebrow="SSAs"
        title="Chapters"
        description="Every Sikh Student Association with its leader, last event and a simple 0-100 health score (events 40, members 30, responsiveness 30). Missing inputs show as — and the score is computed from what we have."
      />
      <DataNotice errors={errors} what="chapter" />
      {rows.length === 0 ? (
        <EmptyState title="No chapters found" body="Chapters load from the ssas table." />
      ) : (
        <DataTable<ChapterHealthRow>
          rows={rows}
          rowKey={r => r.id}
          columns={[
            {
              header: 'Chapter',
              cell: r => (
                <>
                  <p className="font-semibold text-teal">{r.name}</p>
                  <p className="text-xs text-teal-ink/60">{[r.school, r.state].filter(Boolean).join(' · ')}</p>
                </>
              ),
            },
            { header: 'Status', cell: r => <Badge tone={r.status === 'live' ? 'good' : 'neutral'}>{r.status ?? '—'}</Badge> },
            { header: 'Leader', cell: r => r.leader ?? '—' },
            { header: 'Last event', cell: r => fmtDate(r.lastEvent) },
            {
              header: 'Health',
              cell: r => {
                const { score, coverage, parts } = r.health;
                if (score === null) return <span className="text-teal-ink/50">—</span>;
                return (
                  <div
                    title={`Events ${parts.events?.toFixed(0) ?? '—'}/40 · Members ${parts.members?.toFixed(0) ?? '—'}/30 · Responsiveness ${parts.responsiveness?.toFixed(0) ?? '—'}/30`}
                  >
                    <Badge tone={TONE[healthTone(score)]}>{score}</Badge>
                    {coverage < 100 && (
                      <span className="ml-2 text-xs text-teal-ink/50">partial · {coverage}% of signal</span>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}
    </>
  );
}
