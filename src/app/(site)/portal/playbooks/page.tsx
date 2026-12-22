import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import PlaybookList, { type Playbook } from '@/components/portal/PlaybookList';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function PlaybooksPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const [pbs, chapters] = await Promise.all([
    safeQuery<Playbook>(
      portalDb().from('playbooks')
        .select('id, slug, title, description, anchor_label, audience, status, playbook_steps(position, title, offset_days, owner_role)')
        .neq('status', 'archived').order('title'),
    ),
    safeQuery<{ id: string; name: string }>(portalDb().from('ssas').select('id, name').eq('is_current', true).order('name')),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Playbooks"
        title="Playbooks"
        description="Repeatable work as a checklist. Pick a date and a project appears with every task dated and assigned to whoever holds the role."
      />
      {pbs.error && <p className="mb-4 text-sm text-amber-800">{pbs.error}</p>}
      <PlaybookList playbooks={pbs.data} chapters={chapters.data} isDirector={ctx.role === 'director'} />
    </>
  );
}
