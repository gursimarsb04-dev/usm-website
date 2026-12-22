import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import AgentChat from '@/components/portal/AgentChat';
import { safePage } from '@/lib/agent-chat';
import { okPortal } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function AskPage({ searchParams }: { searchParams?: { from?: string; mode?: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Agent"
        title="Ask USM"
        description="Questions about USM's data, drafts, and turning meeting notes into proposed tasks. Answers use your own portal permissions."
      />
      <AgentChat page={safePage(searchParams?.from)} initialMode={searchParams?.mode === 'notes' ? 'notes' : 'ask'} />
    </div>
  );
}
