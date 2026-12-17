'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SOCIAL_KEYS, type ChapterPageContent, type Leader } from '@/lib/ssa-page-content';
import { api, cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from '@/components/ssa/ui';
import {
  CHAPTER_SHORT_HANDLES,
  ROOT_DOMAIN,
  RESERVED_SUBDOMAINS,
  chapterShareUrl,
  isValidSubdomain,
} from '@/lib/subdomain';

type EditorState = ChapterPageContent & { leaders_confirmed: boolean; slug?: string };

function needsHandover(last: string | null): boolean {
  if (!last) return true;
  const then = new Date(last).getTime();
  if (Number.isNaN(then)) return true;
  // Prompt once a year (roughly fall handover window).
  return Date.now() - then > 300 * 24 * 60 * 60 * 1000;
}

export default function ContentPage() {
  const [loaded, setLoaded] = useState(false);
  const [about, setAbout] = useState('');
  const [tagline, setTagline] = useState('');
  const [welcome, setWelcome] = useState('');
  const [meetsWhen, setMeetsWhen] = useState('');
  const [meetsWhere, setMeetsWhere] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [join, setJoin] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [showBoard, setShowBoard] = useState(false);
  const [lastConfirmed, setLastConfirmed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([
      api<EditorState>('/api/ssa/content'),
      fetch('/api/ssa/page-update-request').then((r) => r.json()).catch(() => ({})),
    ]).then(([r, meta]) => {
      if (r.ok) {
        setAbout(r.data.about ?? '');
        setTagline(r.data.tagline ?? '');
        setWelcome(r.data.welcome_text ?? '');
        setMeetsWhen(r.data.meets_when ?? '');
        setMeetsWhere(r.data.meets_where ?? '');
        setLogoUrl(r.data.logo_url ?? '');
        setCoverUrl(r.data.cover_photo_url ?? '');
        setLeaders(r.data.leaders);
        setSocials(r.data.socials as Record<string, string>);
        setJoin(r.data.join_url ?? '');
        setSubdomain(r.data.subdomain ?? '');
        setShowBoard(Boolean(r.data.leaders_confirmed));
        setLastConfirmed(r.data.last_confirmed_at);
        if (r.data.slug) setSlug(r.data.slug);
      } else setMsg({ kind: 'err', text: r.error });
      if (meta?.leaderOf) setSlug(meta.leaderOf);
      setLoaded(true);
    });
  }, []);

  const handover = useMemo(() => needsHandover(lastConfirmed), [lastConfirmed]);

  const shareUrl = useMemo(() => {
    if (!slug) return '';
    const short = Object.entries(CHAPTER_SHORT_HANDLES).find(([, s]) => s === slug)?.[0];
    return chapterShareUrl({ slug, subdomain: subdomain || short || null });
  }, [slug, subdomain]);

  const subdomainError = useMemo(() => {
    const t = subdomain.trim().toLowerCase();
    if (!t) return null;
    if (RESERVED_SUBDOMAINS.has(t)) return 'That name is reserved';
    if (!isValidSubdomain(t)) return 'Use 2–63 lowercase letters, numbers, or hyphens';
    return null;
  }, [subdomain]);

  async function copyShareLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg({ kind: 'err', text: 'Could not copy link' });
    }
  }

  async function save(e: React.FormEvent, opts: { confirmNow?: boolean } = {}) {
    e.preventDefault();
    if (subdomainError) {
      setMsg({ kind: 'err', text: subdomainError });
      return;
    }
    setBusy(true);
    setMsg(null);
    const r = await api<EditorState>('/api/ssa/content', {
      method: 'PUT',
      body: JSON.stringify({
        about,
        tagline,
        welcome_text: welcome,
        meets_when: meetsWhen,
        meets_where: meetsWhere,
        logo_url: logoUrl,
        cover_photo_url: coverUrl,
        subdomain,
        leaders: leaders.filter((l) => l.name.trim()),
        socials,
        join_url: join,
        leaders_confirmed: showBoard,
        confirm_now: opts.confirmNow === true,
      }),
    });
    setBusy(false);
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    setLeaders(r.data.leaders);
    setSocials(r.data.socials as Record<string, string>);
    setJoin(r.data.join_url ?? '');
    setSubdomain(r.data.subdomain ?? '');
    setShowBoard(Boolean(r.data.leaders_confirmed));
    setLastConfirmed(r.data.last_confirmed_at);
    if (r.data.slug) setSlug(r.data.slug);
    setMsg({ kind: 'ok', text: opts.confirmNow ? 'Confirmed for this year. Public page updated.' : 'Saved. Your public page is updated.' });
  }

  if (!loaded) return <p className="text-teal-soft">Loading…</p>;

  return (
    <form onSubmit={(e) => save(e)} className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-teal">My page</h1>
        <p className="mt-1 text-teal-ink/70">What appears on your public chapter page. Names and roles only — no phones, emails, or addresses.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {slug ? (
            <Link href={`/ssas/${slug}`} className="text-sm font-semibold text-teal underline" target="_blank">
              View public page ↗
            </Link>
          ) : null}
          {shareUrl ? (
            <button type="button" onClick={copyShareLink} className={ghostBtn}>
              {copied ? 'Copied!' : 'Share / Copy link'}
            </button>
          ) : null}
        </div>
        {shareUrl ? <p className="mt-2 break-all text-xs text-teal-soft">{shareUrl}</p> : null}
      </div>

      {handover ? (
        <section className="rounded-2xl border border-gold/60 bg-gold/15 p-5">
          <h2 className="font-display text-lg font-bold text-teal">Fall handover check</h2>
          <p className="mt-1 text-sm text-teal-ink/80">Is this still your board and links for the new school year?</p>
          <button
            type="button"
            disabled={busy}
            onClick={(e) => save(e as unknown as React.FormEvent, { confirmNow: true })}
            className={`${primaryBtn} mt-4`}
          >
            Yes — confirm for this year
          </button>
        </section>
      ) : null}

      <section className={cardCls}>
        <label htmlFor="tagline" className={labelCls}>One-line tagline</label>
        <input id="tagline" maxLength={160} value={tagline} onChange={(e) => setTagline(e.target.value)} className={inputCls} placeholder="Community · Seva · Sikhi" />
        <label htmlFor="about" className={`${labelCls} mt-4`}>About your chapter</label>
        <textarea id="about" rows={5} maxLength={6000} value={about} onChange={(e) => setAbout(e.target.value)} className={inputCls} />
        <label htmlFor="welcome" className={`${labelCls} mt-4`}>Welcome for first-years</label>
        <textarea id="welcome" rows={3} maxLength={2000} value={welcome} onChange={(e) => setWelcome(e.target.value)} className={inputCls} placeholder="Optional — shown in “New here?”" />
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Meetings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="meets-when" className={labelCls}>When</label>
            <input id="meets-when" value={meetsWhen} onChange={(e) => setMeetsWhen(e.target.value)} className={inputCls} placeholder="Thursdays 7pm" />
          </div>
          <div>
            <label htmlFor="meets-where" className={labelCls}>Where</label>
            <input id="meets-where" value={meetsWhere} onChange={(e) => setMeetsWhere(e.target.value)} className={inputCls} placeholder="Student Union 201" />
          </div>
        </div>
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Custom subdomain</h2>
        <p className="mt-1 text-sm text-teal-ink/70">
          Visitors can open your page at <span className="font-semibold">yourname.{ROOT_DOMAIN}</span>. Leave blank to use the short path on the main site.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            id="subdomain"
            value={subdomain}
            onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            className={`${inputCls} max-w-[14rem]`}
            placeholder="rusikh"
            aria-invalid={Boolean(subdomainError)}
            aria-describedby={subdomainError ? 'subdomain-error' : undefined}
          />
          <span className="text-sm font-semibold text-teal-soft">.{ROOT_DOMAIN}</span>
        </div>
        {subdomainError ? (
          <p id="subdomain-error" className="mt-2 text-sm text-red-700">{subdomainError}</p>
        ) : subdomain ? (
          <p className="mt-2 text-xs text-teal-soft">Preview: https://{subdomain}.{ROOT_DOMAIN}</p>
        ) : null}
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Look</h2>
        <div className="mt-4 grid gap-4">
          <div>
            <label htmlFor="logo" className={labelCls}>Logo image URL</label>
            <input id="logo" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} className={inputCls} placeholder="https://" />
          </div>
          <div>
            <label htmlFor="cover" className={labelCls}>Cover photo URL</label>
            <input id="cover" value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} className={inputCls} placeholder="https://" />
          </div>
        </div>
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Leaders</h2>
        <p className="mt-1 text-sm text-teal-ink/70">Names and roles only. Do not add phone numbers, emails, or addresses.</p>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-mist/70 px-4 py-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-teal"
            checked={showBoard}
            onChange={(e) => setShowBoard(e.target.checked)}
          />
          <span>
            <span className="block text-sm font-semibold text-teal-ink">Show our board on the public page</span>
            <span className="block text-xs text-teal-soft">Off by default. Turn on only when these names are current.</span>
          </span>
        </label>
        <div className="mt-4 space-y-3">
          {leaders.map((l, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label="Leader name" placeholder="Name" value={l.name} onChange={(e) => setLeaders(leaders.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={inputCls} />
              <input aria-label="Leader role" placeholder="Role (e.g. President)" value={l.role ?? ''} onChange={(e) => setLeaders(leaders.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} className={inputCls} />
              <button type="button" onClick={() => setLeaders(leaders.filter((_, j) => j !== i))} className="shrink-0 px-2 text-sm font-semibold text-red-700" aria-label="Remove leader">Remove</button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setLeaders([...leaders, { name: '' }])} className={`${ghostBtn} mt-4`}>Add a leader</button>
      </section>

      <section id="join" className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Socials and joining</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {SOCIAL_KEYS.map((k) => (
            <div key={k}>
              <label htmlFor={`s-${k}`} className={`${labelCls} capitalize`}>{k === 'x' ? 'X / Twitter' : k}</label>
              <input id={`s-${k}`} value={socials[k] ?? ''} onChange={(e) => setSocials({ ...socials, [k]: e.target.value })} placeholder={k === 'instagram' ? '@handle or link' : 'https://'} className={inputCls} />
            </div>
          ))}
        </div>
        <div className="mt-4">
          <label htmlFor="join" className={labelCls}>Join / chat link</label>
          <input id="join" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="https:// (signup form, GroupMe, Linktree…)" className={inputCls} />
        </div>
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Mobile preview</h2>
        <p className="mt-1 text-sm text-teal-soft">Rough phone layout of what visitors will see.</p>
        <div className="mx-auto mt-4 w-full max-w-[280px] overflow-hidden rounded-[1.75rem] border-4 border-teal-ink/80 bg-sand shadow-lg">
          <div className="h-16 bg-gradient-to-br from-teal to-teal-ink" />
          <div className="-mt-8 flex flex-col items-center px-4 pb-5">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gold font-display text-lg font-bold text-teal-ink ring-4 ring-sand">
              SSA
            </div>
            <p className="mt-2 text-center font-display text-sm font-bold text-teal-ink">{tagline || 'Your chapter name'}</p>
            <p className="mt-1 line-clamp-3 text-center text-[11px] leading-snug text-teal-ink/70">
              {about || welcome || 'About text and welcome will show here.'}
            </p>
            <div className="mt-3 w-full rounded-xl bg-teal py-2 text-center text-[11px] font-semibold text-white">
              {join ? 'Join this chapter' : socials.instagram ? 'Follow on Instagram' : 'Primary action'}
            </div>
            {(meetsWhen || meetsWhere) && (
              <p className="mt-2 text-[10px] text-teal-soft">
                {[meetsWhen, meetsWhere].filter(Boolean).join(' · ')}
              </p>
            )}
            {showBoard && leaders.some((l) => l.name.trim()) ? (
              <p className="mt-2 text-[10px] text-teal-soft">Board: {leaders.filter((l) => l.name.trim()).slice(0, 3).map((l) => l.name).join(', ')}</p>
            ) : (
              <p className="mt-2 text-[10px] text-teal-soft/70">Board hidden until you turn it on</p>
            )}
          </div>
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save changes'}</button>
        {msg && <p role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-teal' : 'text-red-700'}`}>{msg.text}</p>}
      </div>
    </form>
  );
}
