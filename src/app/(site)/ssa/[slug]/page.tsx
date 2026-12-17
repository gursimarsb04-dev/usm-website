import { redirect } from 'next/navigation';

/** Canonical chapter URL is /ssas/[slug]. */
export default function SsaSlugRedirect({ params }: { params: { slug: string } }) {
  redirect(`/ssas/${params.slug}`);
}
