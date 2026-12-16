import Link from 'next/link';
import type { Metadata } from 'next';
import LoginForm from './LoginForm';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import { getProfile } from '@/lib/auth';
import { homePathForRole } from '@/lib/roles';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Login',
  robots: { index: false, follow: false },
};

const NOTICES: Record<string, string> = {
  callback: 'That sign-in link was invalid or has expired. Request a new one below.',
  unavailable: 'We had trouble checking your sign-in. Please try again.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string; notice?: string };
}) {
  const configured = isSupabaseConfigured();

  if (configured) {
    const profile = await getProfile();
    if (profile) redirect(homePathForRole(profile.role));
  }

  const notice = NOTICES[searchParams.error ?? ''] ?? NOTICES[searchParams.notice ?? ''];

  return (
    <div className="flex min-h-[calc(100vh-65px)]">
      <div className="hidden lg:flex flex-col justify-between bg-teal text-white w-[45%] shrink-0 p-14">
        <div>
          <p className="text-gold font-display text-xs tracking-widest uppercase font-semibold">
            United Sikh Movement
          </p>
          <h1 className="font-display text-5xl font-bold mt-4 leading-tight">
            Sign in to
            <br />
            USM
          </h1>
          <p className="mt-5 text-white/70 text-lg leading-relaxed max-w-xs">
            Directors, sevadaars, and chapter leaders: one link, no password.
          </p>
        </div>
        <div className="space-y-4 text-sm text-white/60">
          {['Team dashboard', 'Chapter leader home', 'Events and announcements'].map((f) => (
            <div key={f} className="flex items-center gap-3">
              <span className="text-gold text-base">✦</span>
              <span>{f}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-14 bg-sand/40">
        <div className="w-full max-w-sm">
          <div className="lg:hidden text-center mb-10">
            <p className="text-gold-deep font-display text-xs tracking-widest uppercase font-semibold">
              United Sikh Movement
            </p>
            <h1 className="font-display text-3xl font-bold text-teal mt-1">Login</h1>
          </div>

          <h2 className="font-display text-2xl font-bold text-teal">Welcome back</h2>
          <p className="text-teal-soft text-sm mt-1">
            Enter your email and we&apos;ll send you a secure sign-in link.
          </p>

          {notice && configured && (
            <p role="alert" className="mt-5 rounded-xl bg-gold/30 px-4 py-3 text-sm text-teal-ink">
              {notice}
            </p>
          )}

          {configured ? (
            <LoginForm next={searchParams.next} />
          ) : (
            <div className="mt-8 rounded-2xl border border-dashed border-teal/20 bg-white/60 px-6 py-8 text-center">
              <span className="inline-block w-3 h-3 rotate-45 bg-gold/60 mb-4" aria-hidden />
              <p className="font-display text-lg font-semibold text-teal">Sign-in isn&apos;t set up yet</p>
              <p className="mt-2 text-sm text-teal-ink/70 leading-relaxed">
                Accounts are coming soon. In the meantime, chapter leaders can use the{' '}
                <Link href="/portal/login" className="text-teal underline decoration-gold decoration-2 underline-offset-4">
                  SSA Portal
                </Link>
                .
              </p>
            </div>
          )}

          <p className="mt-8 text-center text-xs text-teal-soft leading-relaxed">
            Need access?
            <br />
            <a href="mailto:tech@unitedsikhmovement.org" className="text-teal underline underline-offset-4">
              Contact your USM coordinator
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
