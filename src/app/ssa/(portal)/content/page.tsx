'use client';
import { useEffect, useState } from 'react';
import { SOCIAL_KEYS, type ChapterPageContent, type Leader } from '@/lib/ssa-page-content';
import { api, cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from '@/components/ssa/ui';

export default function ContentPage() {
  const [loaded, setLoaded] = useState(false);
  const [about, setAbout] = useState('');
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [join, setJoin] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api<ChapterPageContent>('/api/ssa/content').then((r) => {
      if (r.ok) {
        setAbout(r.data.about ?? '');
        setLeaders(r.data.leaders);
        setSocials(r.data.socials as Record<string, string>);
        setJoin(r.data.join_url ?? '');
      } else setMsg({ kind: 'err', text: r.error });
      setLoaded(true);
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await api<ChapterPageContent>('/api/ssa/content', {
      method: 'PUT',
      body: JSON.stringify({ about, leaders: leaders.filter((l) => l.name.trim()), socials, join_url: join }),
    });
    setBusy(false);
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    setLeaders(r.data.leaders);
    setSocials(r.data.socials as Record<string, string>);
    setJoin(r.data.join_url ?? '');
    setMsg({ kind: 'ok', text: 'Saved. Your public page is updated.' });
  }

  if (!loaded) return <p className="text-teal-soft">Loading…</p>;

  return (
    <form onSubmit={save} className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-teal">Page content</h1>
        <p className="mt-1 text-teal-ink/70">What appears on your public chapter page.</p>
      </div>

      <section className={cardCls}>
        <label htmlFor="about" className={labelCls}>About your chapter</label>
        <textarea id="about" rows={6} maxLength={6000} value={about} onChange={(e) => setAbout(e.target.value)} className={inputCls} />
      </section>

      <section className={cardCls}>
        <h2 className="font-display text-lg font-bold text-teal">Leaders</h2>
        <p className="mt-1 text-sm text-teal-ink/70">Names and roles only. Do not add phone numbers, emails, or addresses.</p>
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

      <section className={cardCls}>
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
          <label htmlFor="join" className={labelCls}>Join / contact link</label>
          <input id="join" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="https:// (signup form, GroupMe, Linktree…)" className={inputCls} />
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save changes'}</button>
        {msg && <p role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-teal' : 'text-red-700'}`}>{msg.text}</p>}
      </div>
    </form>
  );
}
