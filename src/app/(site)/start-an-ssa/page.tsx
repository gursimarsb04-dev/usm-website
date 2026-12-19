// The growth funnel: no SSA at your school? Start one.
import Link from 'next/link';
import ApplyForm from './ApplyForm';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  path: '/start-an-ssa',
  title: 'Start an SSA',
  description:
    'No Sikh Student Association at your school? Apply in two minutes and a USM coordinator will reach out within a week with a starter kit and funding guide.',
});

const steps = [
  { t: 'Tell us about your campus', b: 'Fill out the form. It takes two minutes.' },
  { t: 'We reach out within a week', b: 'A USM coordinator walks you through the starter kit: constitution template, first-event playbook, and funding guide.' },
  { t: 'Launch with the network behind you', b: 'Your chapter joins a national network of 40+ SSAs, with speakers, funding support, and a sangat from day one.' },
];

export default function StartAnSSA() {
  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <div className="grid gap-12 md:grid-cols-[1fr_1.2fr] md:gap-16">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">Start an SSA</h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">
            No Sikh Student Association at your school? You&apos;re exactly who this page is for. Here&apos;s how it
            works.
          </p>
          <ol className="mt-8 border-t border-ink">
            {steps.map((s) => (
              <li key={s.t} className="border-b border-rule py-5">
                <h2 className="font-display text-lg font-semibold text-ink">{s.t}</h2>
                <p className="mt-1 leading-relaxed text-muted">{s.b}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-muted">
            Already have an SSA?{' '}
            <Link href="/join-network" className="font-semibold text-brand hover:text-brand-hover">Join the network</Link>{' '}
            or{' '}
            <Link href="/resources" className="font-semibold text-brand hover:text-brand-hover">open the SSA Hub</Link>.
          </p>
        </div>
        <section className="self-start rounded-panel bg-stone p-6 md:p-8" aria-labelledby="apply-heading">
          <h2 id="apply-heading" className="mb-6 font-display text-2xl font-bold text-navy">Apply to start a chapter</h2>
          <ApplyForm />
        </section>
      </div>
    </div>
  );
}
