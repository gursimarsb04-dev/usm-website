'use client';
import { useEffect, useState } from 'react';
import { EVENT_TYPES } from '@/lib/event-types';
import { api, cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from '@/components/ssa/ui';

type Ev = {
  id: string; title: string; description: string | null; starts_at: string; ends_at: string | null;
  location: string | null; registration_url: string | null; type: string | null; status: string | null;
};

// <input type="datetime-local"> wants local "YYYY-MM-DDTHH:mm"
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export default function EventsPage() {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [editing, setEditing] = useState<Ev | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api<Ev[]>('/api/ssa/events').then((r) => (r.ok ? setEvents(r.data) : (setEvents([]), setMsg({ kind: 'err', text: r.error }))));
  }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const payload = {
      ...(editing ? { id: editing.id } : {}),
      title: f.get('title'),
      description: f.get('description'),
      location: f.get('location'),
      type: f.get('type') || null,
      registration_url: f.get('registration_url'),
      starts_at: f.get('starts_at') ? new Date(f.get('starts_at') as string).toISOString() : '',
      ends_at: f.get('ends_at') ? new Date(f.get('ends_at') as string).toISOString() : '',
    };
    setBusy(true);
    setMsg(null);
    const r = await api<Ev>('/api/ssa/events', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
    setBusy(false);
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    setEvents((prev) => {
      const list = prev ?? [];
      const next = editing ? list.map((x) => (x.id === r.data.id ? r.data : x)) : [r.data, ...list];
      return next.sort((a, b) => +new Date(b.starts_at) - +new Date(a.starts_at));
    });
    setMsg({ kind: 'ok', text: editing ? 'Event updated.' : 'Event added.' });
    setEditing(null);
    form.reset();
  }

  async function remove(ev: Ev) {
    if (!confirm(`Delete "${ev.title}"?`)) return;
    const r = await api(`/api/ssa/events?id=${encodeURIComponent(ev.id)}`, { method: 'DELETE' });
    if (!r.ok) return setMsg({ kind: 'err', text: r.error });
    setEvents((prev) => (prev ?? []).filter((x) => x.id !== ev.id));
    if (editing?.id === ev.id) setEditing(null);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-5">
      <div className="lg:col-span-2">
        <h1 className="font-display text-3xl font-bold text-teal">Chapter events</h1>
        <p className="mt-1 text-teal-ink/70">These show on your public page and the national calendar.</p>
        <form key={editing?.id ?? 'new'} onSubmit={save} className={`${cardCls} mt-6 space-y-4`}>
          <h2 className="font-display text-lg font-bold text-teal">{editing ? 'Edit event' : 'Add an event'}</h2>
          <div>
            <label htmlFor="title" className={labelCls}>Title</label>
            <input id="title" name="title" required defaultValue={editing?.title ?? ''} className={inputCls} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="starts_at" className={labelCls}>Starts</label>
              <input id="starts_at" name="starts_at" type="datetime-local" required defaultValue={toLocalInput(editing?.starts_at ?? null)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="ends_at" className={labelCls}>Ends (optional)</label>
              <input id="ends_at" name="ends_at" type="datetime-local" defaultValue={toLocalInput(editing?.ends_at ?? null)} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="location" className={labelCls}>Location</label>
            <input id="location" name="location" defaultValue={editing?.location ?? ''} className={inputCls} />
          </div>
          <div>
            <label htmlFor="type" className={labelCls}>Type</label>
            <select id="type" name="type" defaultValue={editing?.type ?? ''} className={inputCls}>
              <option value="">No type</option>
              {EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="registration_url" className={labelCls}>Registration link (optional)</label>
            <input id="registration_url" name="registration_url" defaultValue={editing?.registration_url ?? ''} className={inputCls} placeholder="https://" />
          </div>
          <div>
            <label htmlFor="description" className={labelCls}>Description</label>
            <textarea id="description" name="description" rows={3} defaultValue={editing?.description ?? ''} className={inputCls} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add event'}</button>
            {editing && <button type="button" onClick={() => setEditing(null)} className={ghostBtn}>Cancel</button>}
          </div>
          {msg && <p role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-teal' : 'text-red-700'}`}>{msg.text}</p>}
        </form>
      </div>

      <div className="lg:col-span-3">
        <h2 className="font-display text-xl font-bold text-teal">Your events</h2>
        {events === null ? (
          <p className="mt-4 text-teal-soft">Loading…</p>
        ) : events.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-teal/20 bg-white/60 p-8 text-center text-teal-ink/70">No events yet. Add your first one.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {events.map((ev) => (
              <li key={ev.id} className={`${cardCls} flex flex-wrap items-start justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="font-display font-semibold text-teal-ink">{ev.title}</div>
                  <div className="text-sm text-teal-ink/70">
                    {new Date(ev.starts_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                    {ev.location && ` · ${ev.location}`}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-teal-soft">
                    {ev.type && <span className="rounded-full bg-mist px-2 py-0.5">{ev.type}</span>}
                    {ev.status && ev.status !== 'approved' && <span className="rounded-full bg-gold/40 px-2 py-0.5 text-teal-ink">{ev.status}</span>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => { setEditing(ev); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={ghostBtn}>Edit</button>
                  <button onClick={() => remove(ev)} className="rounded-full border-2 border-red-200 px-5 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
