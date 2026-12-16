import Link from 'next/link';
import type { LeaderState } from '@/lib/ssa-auth';
import { LOGIN_HREF } from '@/lib/ssa-auth';

type Blocked = Exclude<LeaderState, { status: 'ok' }>;

const COPY: Record<Blocked['status'], { title: string; body: string }> = {
  'no-env': {
    title: 'The leader dashboard is not available yet',
    body: 'This site is not connected to its database in this environment. Check back soon, or reach out to the USM team.',
  },
  'signed-out': {
    title: 'Sign in to open your chapter dashboard',
    body: 'The SSA leader dashboard is for chapter leaders. Sign in with your leader account to manage your chapter.',
  },
  'wrong-role': {
    title: 'This area is for SSA leaders',
    body: 'Your account is not set up as a chapter leader. If you lead an SSA, ask the USM team to link your account to your chapter.',
  },
  'no-chapter': {
    title: 'Your account is not linked to a chapter yet',
    body: 'You are signed in as a leader, but no chapter is attached to your profile. Ask the USM team to link you to your SSA.',
  },
};

export default function AccessNotice({ state }: { state: Blocked }) {
  const c = COPY[state.status];
  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center">
      <span className="inline-block h-3 w-3 rotate-45 bg-gold/70" aria-hidden />
      <h1 className="mt-4 font-display text-2xl font-bold text-teal">{c.title}</h1>
      <p className="mt-3 leading-relaxed text-teal-ink/70">{c.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {state.status === 'signed-out' && (
          <Link href={LOGIN_HREF} className="rounded-full bg-teal px-6 py-3 font-display font-semibold text-white hover:bg-teal-ink">
            Sign in
          </Link>
        )}
        <Link href="/contact" className="rounded-full border-2 border-teal px-6 py-3 font-display font-semibold text-teal hover:bg-teal hover:text-white">
          Contact USM
        </Link>
        <Link href="/" className="rounded-full px-6 py-3 font-semibold text-teal-soft underline decoration-gold underline-offset-4">
          Back to home
        </Link>
      </div>
    </div>
  );
}
