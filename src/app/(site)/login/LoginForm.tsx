'use client';
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { CODE_MAX, CODE_MIN, codeDigits, sendErrorMessage } from '@/lib/login-code';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/supabase-config';

// Sign-in is invite-only: password, magic link or email code for existing accounts.
const ALLOW_SIGNUP = false;

type State = 'idle' | 'loading' | 'sent' | 'error';
type Mode = 'password' | 'link' | 'code';

function safeNext(value: string | undefined): string | undefined {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return undefined;
  return value;
}

export default function LoginForm({ next }: { next?: string }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<Mode>('password');
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');
  const [awaitingCode, setAwaitingCode] = useState(false);

  async function sendOtp(e: React.FormEvent) {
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
        options: {
          emailRedirectTo: redirectTo,
          shouldCreateUser: ALLOW_SIGNUP,
          // The same email carries the link and the code, when the Supabase template includes both.
        },
      });
      if (error) {
        setState('error');
        setMessage(sendErrorMessage(error));
        return;
      }
      setState('sent');
      if (mode === 'code') setAwaitingCode(true);
    } catch {
      setState('error');
      setMessage('Something went wrong sending your link. Please try again in a moment.');
    }
  }

  // Password sign-in sends no email, so it is not affected by the hourly email limit.
  async function signInPassword(e: React.FormEvent) {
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
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setState('error');
        setMessage(
          /invalid login credentials/i.test(error.message)
            ? 'That email and password do not match. Check them, or sign in with an email link instead.'
            : 'Something went wrong signing in. Please try again in a moment.',
        );
        return;
      }
      window.location.href = safeNext(next) || '/portal';
    } catch {
      setState('error');
      setMessage('Something went wrong signing in. Please try again in a moment.');
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    const url = getSupabaseUrl();
    const anon = getSupabaseAnonKey();
    if (!url || !anon) return;
    setState('loading');
    try {
      const supabase = createBrowserClient(url, anon);
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: 'email',
      });
      if (error) {
        setState('error');
        setMessage('That code did not work. Check the email and try again.');
        return;
      }
      const dest = safeNext(next) || '/portal';
      window.location.href = dest;
    } catch {
      setState('error');
      setMessage('Something went wrong verifying the code.');
    }
  }

  if (state === 'sent' && !awaitingCode) {
    return (
      <div className="mt-8 rounded-2xl border border-teal/15 bg-white px-6 py-8 text-center">
        <span className="inline-block w-3 h-3 rotate-45 bg-gold mb-4" aria-hidden />
        <p className="font-display text-lg font-semibold text-teal">Check your email</p>
        <p className="mt-2 text-sm text-teal-ink/70 leading-relaxed">
          We sent a sign-in link to <strong>{email}</strong>. Open it on this device to finish signing in.
        </p>
        <button
          type="button"
          onClick={() => {
            // No second email: the one just sent has the code too, and only a few can go out per hour.
            setState('idle');
            setAwaitingCode(true);
          }}
          className="mt-5 text-sm font-semibold text-teal underline decoration-gold decoration-2 underline-offset-8 hover:text-brand"
        >
          Enter the code from the email instead
        </button>
      </div>
    );
  }

  if (awaitingCode) {
    return (
      <form onSubmit={verifyCode} className="mt-8 grid gap-4">
        <p className="text-sm text-teal-ink/75">
          Enter the code emailed to <strong>{email}</strong>. This helps when the magic link opens in another browser.
        </p>
        <label className="text-sm font-medium text-teal-ink">
          Code
          <input
            value={code}
            onChange={(e) => {
              setCode(codeDigits(e.target.value));
              if (state === 'error') setState('idle');
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern={`[0-9]{${CODE_MIN},${CODE_MAX}}`}
            className="mt-1 w-full rounded-xl border border-teal/20 bg-white px-4 py-3 text-sm tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-teal/30"
            placeholder="12345678"
          />
        </label>
        {state === 'error' && (
          <p role="alert" className="text-sm text-red-600 font-medium">{message}</p>
        )}
        <button
          type="submit"
          disabled={code.length < CODE_MIN || state === 'loading'}
          className="mt-2 w-full rounded-full bg-teal text-white py-3.5 font-display font-semibold text-base hover:bg-teal-ink transition-colors disabled:opacity-40"
        >
          {state === 'loading' ? 'Checking…' : 'Verify code'}
        </button>
        <button
          type="button"
          onClick={() => {
            setAwaitingCode(false);
            setState('idle');
          }}
          className="text-sm font-semibold text-teal underline"
        >
          Use a different email
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={mode === 'password' ? signInPassword : sendOtp} className="mt-8 grid gap-4">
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

      {mode === 'password' && (
        <label className="text-sm font-medium text-teal-ink">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (state === 'error') setState('idle');
            }}
            required
            autoComplete="current-password"
            className="mt-1 w-full rounded-xl border border-teal/20 bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 transition-shadow"
          />
        </label>
      )}

      <fieldset className="text-sm">
        <legend className="font-medium text-teal-ink">How do you want to sign in?</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={mode === 'password'} onChange={() => setMode('password')} />
            Password
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={mode === 'link'} onChange={() => setMode('link')} />
            Email me a link
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" checked={mode === 'code'} onChange={() => setMode('code')} />
            Email me a code
          </label>
        </div>
      </fieldset>

      {state === 'error' && (
        <p role="alert" className="text-sm text-red-600 font-medium">
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={!email || (mode === 'password' && !password) || state === 'loading'}
        className="mt-2 w-full rounded-full bg-teal text-white py-3.5 font-display font-semibold text-base hover:bg-teal-ink transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {state === 'loading'
          ? mode === 'password' ? 'Signing in…' : 'Sending…'
          : mode === 'password' ? 'Sign in' : mode === 'code' ? 'Email me a code' : 'Email me a sign-in link'}
      </button>
      <button
        type="button"
        disabled={!email.trim() || state === 'loading'}
        onClick={() => {
          setState('idle');
          setAwaitingCode(true);
        }}
        className="text-sm font-semibold text-teal underline disabled:opacity-40"
      >
        I already have a code
      </button>
    </form>
  );
}
