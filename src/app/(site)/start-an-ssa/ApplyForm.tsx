'use client';
import { useState } from 'react';
import { track } from '@/lib/track';
import { buttonClass } from '@/components/Button';
import { Field, Honeypot, inputClass } from '@/components/forms/fields';

export default function ApplyForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('sending');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: f.get('name'),
        email: f.get('email'),
        school: f.get('school'),
        city: f.get('city'),
        state: f.get('state'),
        message: f.get('message'),
        website: f.get('website') || '',
      }),
    }).catch(() => null);
    // Primary Ads CONTACT conversion — fire only after a successful submit,
    // never on button click or form start.
    if (res?.ok) track('chapter_application');
    setState(res?.ok ? 'done' : 'error');
  }

  if (state === 'done')
    return (
      <div role="status" className="rounded-panel bg-brand-tint p-6">
        <p className="font-display text-lg font-semibold text-navy">Application received.</p>
        <p className="mt-2 text-muted">A USM coordinator will email you within a week.</p>
      </div>
    );

  return (
    <form onSubmit={submit} className="relative grid gap-5">
      <Honeypot id="apply-website" />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="apply-name" label="Your name">
          <input id="apply-name" name="name" required maxLength={120} autoComplete="name" className={inputClass} />
        </Field>
        <Field id="apply-email" label="Email">
          <input id="apply-email" name="email" required type="email" maxLength={254} autoComplete="email" className={inputClass} />
        </Field>
      </div>
      <Field id="apply-school" label="School">
        <input id="apply-school" name="school" required maxLength={160} autoComplete="organization" className={inputClass} />
      </Field>
      <div className="grid grid-cols-2 gap-5">
        <Field id="apply-city" label="City" optional>
          <input id="apply-city" name="city" maxLength={80} className={inputClass} />
        </Field>
        <Field id="apply-state" label="State" optional>
          <input id="apply-state" name="state" maxLength={40} className={inputClass} />
        </Field>
      </div>
      <Field id="apply-message" label="Anything we should know?" optional>
        <textarea id="apply-message" name="message" rows={3} maxLength={2000} className={inputClass} />
      </Field>
      {state === 'error' && (
        <p role="alert" className="text-sm font-semibold text-red-700">Something went wrong. Try again or email us directly.</p>
      )}
      <div>
        <button disabled={state === 'sending'} className={buttonClass('navy', 'disabled:opacity-60')}>
          {state === 'sending' ? 'Sending…' : 'Submit application'}
        </button>
      </div>
    </form>
  );
}
