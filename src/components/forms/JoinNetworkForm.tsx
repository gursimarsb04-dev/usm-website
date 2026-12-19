'use client';
// "Join the network": the native replacement for the SSA Collective Google
// Form. Posts to /api/join-network. Opt-in; nothing is asked of a chapter.
import { useState } from 'react';
import { buttonClass } from '@/components/Button';
import { trackFormSignup } from '@/lib/track';
import { Field, Honeypot, inputClass } from './fields';

const ROLES = [
  { value: 'board', label: 'I’m on an SSA board' },
  { value: 'member', label: 'I’m an SSA member' },
  { value: 'starting', label: 'I want to start an SSA' },
  { value: 'other', label: 'Something else' },
];

export default function JoinNetworkForm({ source = 'join-network' }: { source?: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState('sending');
    const res = await fetch('/api/join-network', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: f.get('name'),
        email: f.get('email'),
        school: f.get('school'),
        ssaName: f.get('ssaName'),
        role: f.get('role'),
        message: f.get('message'),
        website: f.get('website') || '',
        source,
      }),
    }).catch(() => null);
    if (res?.ok) {
      trackFormSignup('join_network', { form_location: source });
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
        <p className="font-display text-lg font-semibold text-navy">You’re in. Welcome to the network.</p>
        <p className="mt-2 text-muted">Someone from the USM team will reach out by email. Use as much or as little as helps.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="relative grid gap-5" noValidate={false}>
      <Honeypot id="jn-website" />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="jn-name" label="Your name">
          <input id="jn-name" name="name" required maxLength={120} autoComplete="name" className={inputClass} />
        </Field>
        <Field id="jn-email" label="Email">
          <input id="jn-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@school.edu" className={inputClass} />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="jn-school" label="School">
          <input id="jn-school" name="school" required maxLength={160} autoComplete="organization" placeholder="e.g. UC Davis" className={inputClass} />
        </Field>
        <Field id="jn-ssa" label="SSA name" optional>
          <input id="jn-ssa" name="ssaName" maxLength={160} className={inputClass} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 font-display text-sm font-semibold text-ink">Which fits you best?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ROLES.map((r, i) => (
            <label key={r.value} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-btn border border-rule-warm bg-white px-4 py-2.5 has-[:checked]:border-navy has-[:checked]:bg-brand-tint">
              <input type="radio" name="role" value={r.value} defaultChecked={i === 0} className="accent-navy" />
              <span className="text-ink">{r.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="jn-message" label="Anything we should know?" optional>
        <textarea id="jn-message" name="message" rows={3} maxLength={2000} className={inputClass} />
      </Field>
      {state === 'error' && <p role="alert" className="text-sm font-semibold text-red-700">{msg}</p>}
      <div>
        <button type="submit" disabled={state === 'sending'} className={buttonClass('navy', 'disabled:opacity-60')}>
          {state === 'sending' ? 'Sending…' : 'Join the network'}
        </button>
        <p className="mt-3 text-sm text-muted">We only use this to welcome you and share resources. No reporting, ever.</p>
      </div>
    </form>
  );
}
