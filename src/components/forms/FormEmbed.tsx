// Server component: loads a native form by slug and renders the
// one-question-at-a-time runner. Drop-in replacement for the old TypeformEmbed.
import { getFormBySlug } from '@/lib/forms-server';
import { isFormOpen } from '@/lib/forms';
import { CONTACT_EMAIL } from '@/lib/site';
import FormRunner from './FormRunner';

export default async function FormEmbed({ slug }: { slug: string }) {
  const form = await getFormBySlug(slug);

  if (!form) {
    return (
      <Notice>
        Registration isn&apos;t available online right now. Please email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-teal underline">
          {CONTACT_EMAIL}
        </a>{' '}
        and we&apos;ll get you set up.
      </Notice>
    );
  }

  if (!isFormOpen(form)) {
    return (
      <Notice>
        <strong className="text-teal">{form.title}</strong> is closed and no longer accepting responses. Questions? Email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-teal underline">
          {CONTACT_EMAIL}
        </a>
        .
      </Notice>
    );
  }

  return <FormRunner form={form} />;
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl border border-mist bg-white px-6 py-10 text-center text-teal-ink/80">{children}</div>;
}
