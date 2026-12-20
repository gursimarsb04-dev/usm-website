import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import FadeUp from '@/components/FadeUp';
import { formatPrice } from '@/lib/events-catalog';
import { getCatalogEventResolved } from '@/lib/events-db';
import RegistrationForm from './RegistrationForm';
import JsonLd from '@/components/JsonLd';
import { catalogEventSchema } from '@/lib/schema';

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const event = await getCatalogEventResolved(params.slug);
  return {
    title: event ? `Register: ${event.title}` : 'Register',
    alternates: { canonical: `/events/${params.slug}/register` },
  };
}

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { canceled?: string };
}) {
  const event = await getCatalogEventResolved(params.slug);
  if (!event) notFound();

  // Events with a bespoke registration page (e.g. the retreat's Google Form,
  // which collects payment) must not also be registerable through this generic
  // form — that path doesn't take payment, so a paid event would silently
  // register people for free. Send them to the real one.
  if (event.registerPath) redirect(event.registerPath);
  // Registration not open yet (price unconfirmed): back to the events list.
  if (event.notOpenYet) redirect('/events');

  const price = formatPrice(event.priceCents, event.currency);

  return (
    <div className="mx-auto max-w-xl px-5 py-16">
      {catalogEventSchema(event) && <JsonLd data={catalogEventSchema(event)!} />}
      <FadeUp>
        <Link href="/events" className="text-sm text-teal-soft hover:text-teal">← All events</Link>
        <p className="mt-4 text-brand font-display tracking-widest uppercase text-xs">Register</p>
        <h1 className="font-display text-4xl font-bold text-teal mt-2">{event.title}</h1>
        <p className="mt-2 text-teal-soft">{event.date}</p>
        <p className="mt-4 text-teal-ink/80 leading-relaxed">{event.blurb}</p>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-mist px-4 py-2">
          <span className="text-xs uppercase tracking-widest text-teal-soft">Ticket</span>
          <span className="font-display font-semibold text-teal">{price}</span>
        </div>

        {searchParams.canceled && (
          <p className="mt-5 rounded-xl bg-gold/20 text-teal-ink px-4 py-3 text-sm">
            Checkout canceled — you haven't been charged. You can try again below.
          </p>
        )}
      </FadeUp>

      <FadeUp className="mt-8">
        <RegistrationForm
          slug={event.slug}
          priceCents={event.priceCents}
          priceLabel={price}
        />
      </FadeUp>

      <p className="mt-6 text-xs text-teal-soft text-center">
        {event.priceCents > 0
          ? 'Payments are processed securely by Stripe. USM is a registered 501(c)(3).'
          : 'This event is free — registering just holds your spot.'}
      </p>
    </div>
  );
}
