'use client';
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/supabase-config';

// Magic-link sign-in is invite-only for now: an email without an account gets
// an error instead of silently creating a (viewer) account. Flip to allow
// self-serve sign-up once the profiles trigger assigns the `viewer` role.
const ALLOW_SIGNUP = false;

type State = 'idle' | 'loading' | 'sent' | 'error';

function safeNext(value: string | undefined): string | undefined {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return undefined;
  return value;
}

export default function LoginForm({ next }: { next?: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const url = getSupabaseUrl();
    const anon = getSupabaseAnonKey();
    if (!url || !anon) {
      setState('error');
      setMessage('Sign-in is not available right now.');
      return;
    }
    setState('loading');
    try {
      const supabase = createBrowserClient(url, anon);
      const dest = safeNext(next);
      const redirectTo = `${window.location.origin}/auth/callback${dest ? `?next=${encodeURIComponent(dest)}` : ''}`;
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo, shouldCreateUser: ALLOW_SIGNUP },
      });
      if (error) {
        setState('error');
        setMessage(
          /signups? not allowed|not found/i.test(error.message)
            ? "We couldn't find an account for that email. Contact your USM coordinator to be invited."
            : 'Something went wrong sending your link. Please try again in a moment.',
        );
        return;
      }
      setState('sent');
    } catch {
      setState('error');
      setMessage('Something went wrong sending your link. Please try again in a moment.');
    }
  }

  if (state === 'sent') {
    return (
      <div className="mt-8 rounded-2xl border border-teal/15 bg-white px-6 py-8 text-center">
        <span className="inline-block w-3 h-3 rotate-45 bg-gold mb-4" aria-hidden />
        <p className="font-display text-lg font-semibold text-teal">Check your email</p>
        <p className="mt-2 text-sm text-teal-ink/70 leading-relaxed">
          We sent a sign-in link to <strong>{email}</strong>. Open it on this device to finish signing in.
        </p>
        <button
          type="button"
          onClick={() => setState('idle')}
          className="mt-5 text-sm font-semibold text-teal underline decoration-gold decoration-2 underline-offset-8 hover:text-gold-deep"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 grid gap-4">
      <label className="text-sm font-medium text-teal-ink">
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (state === 'error') setState('idle');
          }}
          required
          autoComplete="email"
          autoFocus
          placeholder="you@example.com"
          className="mt-1 w-full rounded-xl border border-teal/20 bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 transition-shadow"
        />
      </label>

      {state === 'error' && (
        <p role="alert" className="text-sm text-red-600 font-medium">
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={!email || state === 'loading'}
        className="mt-2 w-full rounded-full bg-teal text-white py-3.5 font-display font-semibold text-base hover:bg-teal-ink transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {state === 'loading' ? 'Sending link…' : 'Email me a sign-in link'}
      </button>
    </form>
  );
}
