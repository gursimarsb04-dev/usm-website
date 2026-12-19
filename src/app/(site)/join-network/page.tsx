// "Join the network": native replacement for the SSA Collective Google Form.
import Link from 'next/link';
import JoinNetworkForm from '@/components/forms/JoinNetworkForm';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  path: '/join-network',
  title: 'Join the SSA network',
  description:
    'Join the United Sikh Movement network of 40+ campus Sikh Student Associations. Free resources, retreats and a national sangat. Use what helps.',
});

const gets = [
  { title: 'A point of contact', body: 'Someone at USM you can email when you need a hand.' },
  { title: 'The SSA Hub', body: 'Event kits, promotion templates and fundraising help.' },
  { title: 'Retreats and conferences', body: 'Meet other SSA boards at the Leadership Retreat and Inter-SSA Conference.' },
];

export default function JoinNetworkPage() {
  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <div className="grid gap-12 md:grid-cols-[1fr_1.3fr] md:gap-16">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">Join the network</h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">
            40+ campus SSAs, one sangat. USM is a resource, not a requirement: joining costs nothing and asks nothing of
            your chapter.
          </p>
          <ul className="mt-8 border-t border-ink">
            {gets.map((g) => (
              <li key={g.title} className="border-b border-rule py-4">
                <p className="font-display font-semibold text-ink">{g.title}</p>
                <p className="mt-1 text-muted">{g.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-muted">
            No SSA on your campus yet?{' '}
            <Link href="/start-an-ssa" className="font-semibold text-brand hover:text-brand-hover">
              Start one
            </Link>
            .
          </p>
        </div>
        <div className="rounded-panel bg-stone p-6 md:p-8">
          <JoinNetworkForm />
        </div>
      </div>
    </div>
  );
}
