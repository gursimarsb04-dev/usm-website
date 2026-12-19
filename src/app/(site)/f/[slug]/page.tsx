import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import FormEmbed from '@/components/forms/FormEmbed';
import { getFormBySlug } from '@/lib/forms-server';

// Shareable link for any native form: unitedsikhmovement.org/f/<slug>.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const form = await getFormBySlug(params.slug);
  return {
    title: form?.title ?? 'Form',
    description: form?.description ?? undefined,
    alternates: { canonical: `/f/${params.slug}` },
    robots: { index: false, follow: true },
  };
}

export default async function FormPage({ params }: { params: { slug: string } }) {
  const form = await getFormBySlug(params.slug);
  if (!form) notFound();

  return (
    <div className="mx-auto max-w-2xl px-5 py-14">
      <p className="font-display text-xs uppercase tracking-widest text-gold-deep">United Sikh Movement</p>
      <h1 className="mt-2 font-display text-4xl font-bold text-teal">{form.title}</h1>
      {form.description && <p className="mt-3 text-teal-ink/75">{form.description}</p>}
      <div className="mt-8">
        <FormEmbed slug={form.slug} />
      </div>
    </div>
  );
}
