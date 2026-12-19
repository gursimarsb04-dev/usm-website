import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import FormBuilder from '@/components/portal/forms/FormBuilder';
import { okPortal, portalDb } from '@/lib/portal';
import { rowToForm } from '@/lib/forms-server';
import { eventsCatalog, formatPrice } from '@/lib/events-catalog';
import { SITE_URL } from '@/lib/site';

export default async function EditFormPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');

  const db = portalDb();
  const { data } = await db.from('forms').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const { count } = await db.from('form_responses').select('id', { count: 'exact', head: true }).eq('form_id', params.id);

  const events = eventsCatalog.map((e) => ({
    slug: e.slug,
    title: e.title,
    price: e.tiers?.length ? `from ${formatPrice(Math.min(...e.tiers.map((t) => t.priceCents)), e.currency)}` : formatPrice(e.priceCents, e.currency),
  }));

  return (
    <>
      <PageHeader
        eyebrow="Forms"
        title={data.title}
        actions={
          <Link href="/portal/forms" className="text-sm font-semibold text-teal-soft hover:text-gold-deep">
            ← All forms
          </Link>
        }
      />
      <FormBuilder initial={rowToForm(data)} events={events} responseCount={count ?? 0} siteUrl={SITE_URL} />
    </>
  );
}
