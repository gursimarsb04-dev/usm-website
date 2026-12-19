'use client';
// Program sign-up: the native replacement for the LSAT Prep and Salok Mahala 9
// Google Forms. Posts to /api/program-interest, keyed by program slug.
import { useState } from 'react';
import { buttonClass } from '@/components/Button';
import { trackFormSignup } from '@/lib/track';
import { Field, Honeypot, inputClass } from './fields';

export default function ProgramInterestForm({ program, cta }: { program: string; cta: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const id = (s: string) => `pi-${program}-${s}`;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState('sending');
    const res = await fetch('/api/program-interest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        program,
        name: f.get('name'),
        email: f.get('email'),
        school: f.get('school'),
        message: f.get('message'),
        website: f.get('website') || '',
        source: `program:${program}`.slice(0, 40),
      }),
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json().catch(() => ({}));
      if (!data.already) trackFormSignup('program_signup', { program });
      setState('done');
    } else {
      const data = await res?.json().catch(() => ({}));
      setMsg(data?.error ?? 'Something went wrong. Please try again.');
      setState('error');
    }
  }

  if (state === 'done') {
    return (
      <div role="status" className="rounded-panel bg-brand-tint p-6">
        <p className="font-display text-lg font-semibold text-navy">You’re signed up.</p>
        <p className="mt-2 text-muted">We’ll email you with next steps.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="relative grid gap-5">
      <Honeypot id={id('website')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={id('name')} label="Your name">
          <input id={id('name')} name="name" required maxLength={120} autoComplete="name" className={inputClass} />
        </Field>
        <Field id={id('email')} label="Email">
          <input id={id('email')} name="email" type="email" required maxLength={254} autoComplete="email" className={inputClass} />
        </Field>
      </div>
      <Field id={id('school')} label="School" optional>
        <input id={id('school')} name="school" maxLength={160} autoComplete="organization" className={inputClass} />
      </Field>
      <Field id={id('message')} label="Anything we should know?" optional>
        <textarea id={id('message')} name="message" rows={3} maxLength={2000} className={inputClass} />
      </Field>
      {state === 'error' && <p role="alert" className="text-sm font-semibold text-red-700">{msg}</p>}
      <div>
        <button type="submit" disabled={state === 'sending'} className={buttonClass('navy', 'disabled:opacity-60')}>
          {state === 'sending' ? 'Sending…' : cta}
        </button>
      </div>
    </form>
  );
}
