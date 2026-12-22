import { redirect } from 'next/navigation';
import { okPortal } from '@/lib/portal';
import MembersPanel from './MembersPanel';

// Affiliation requests for the signed-in leader's chapter (formerly on the PIN dashboard).
export default async function ChapterMembersPage() {
  const ctx = await okPortal(['ssa_leader']);
  if (!ctx) redirect('/portal');
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-2xl font-bold text-teal">Members</h1>
      <p className="mt-1 text-sm text-teal-soft">People asking to join {ctx.ssa?.name ?? 'your chapter'} on the USM site.</p>
      <div className="mt-6">
        <MembersPanel />
      </div>
    </div>
  );
}
