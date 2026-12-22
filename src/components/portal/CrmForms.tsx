'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LINK_KINDS, NOTE_VERBS, ORG_KINDS, PERSON_KINDS, PIPELINE_STAGES, label as lbl, type RecordType } from '@/lib/crm';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-teal-soft';
const btn = 'rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white disabled:opacity-60';

function useSend() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(url: string, method: string, body?: unknown, after?: (data: any) => void) {
    setBusy(true);
    setMsg(null);
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setMsg(data.error || 'Something went wrong');
      return false;
    }
    if (after) after(data);
    else router.refresh();
    return true;
  }
  return { send, msg, setMsg, busy, router };
}

export type RecordValues = {
  id?: string; name?: string; kind?: string; tags?: string[]; pipeline_stage?: string | null; owner_id?: string | null;
  last_contact_on?: string | null; next_step?: string | null; next_step_due?: string | null; notes?: string | null;
  website?: string | null; sensitivity?: string;
};

export function RecordForm({
  type, values = {}, people, isDirector, create,
}: { type: RecordType; values?: RecordValues; people: { id: string; name: string }[]; isDirector: boolean; create?: boolean }) {
  const { send, msg, busy, router } = useSend();
  const kinds: readonly string[] = type === 'person' ? PERSON_KINDS : ORG_KINDS;
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const body: Record<string, unknown> = Object.fromEntries(fd.entries());
        if (!isDirector) delete body.sensitivity;
        const base = `/api/portal/crm/${type}`;
        if (create) {
          await send(base, 'POST', body, (d) => router.push(`${type === 'person' ? '/portal/people' : '/portal/orgs'}/${d.id}`));
        } else {
          await send(`${base}/${values.id}`, 'PATCH', body);
        }
      }}
    >
      <div className="sm:col-span-2">
        <label className={label} htmlFor="r-name">Name</label>
        <input id="r-name" name="name" required maxLength={200} defaultValue={values.name} className={input} />
      </div>
      <div>
        <label className={label} htmlFor="r-kind">Kind</label>
        <select id="r-kind" name="kind" defaultValue={values.kind ?? 'other'} className={input}>
          {kinds.filter((k) => k !== 'donor' || isDirector || values.kind === 'donor').map((k) => <option key={k} value={k}>{lbl(k)}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="r-stage">Pipeline stage</label>
        <select id="r-stage" name="pipeline_stage" defaultValue={values.pipeline_stage ?? ''} className={input}>
          <option value="">Not in a pipeline</option>
          {PIPELINE_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="r-owner">Owner</label>
        <select id="r-owner" name="owner_id" defaultValue={values.owner_id ?? ''} className={input}>
          <option value="">Nobody yet</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="r-tags">Tags (comma separated)</label>
        <input id="r-tags" name="tags" defaultValue={(values.tags ?? []).join(', ')} className={input} />
      </div>
      {type === 'organization' && (
        <div>
          <label className={label} htmlFor="r-web">Website</label>
          <input id="r-web" name="website" defaultValue={values.website ?? ''} className={input} />
        </div>
      )}
      <div>
        <label className={label} htmlFor="r-last">Last contact</label>
        <input id="r-last" name="last_contact_on" type="date" defaultValue={values.last_contact_on ?? ''} className={input} />
      </div>
      <div>
        <label className={label} htmlFor="r-next">Next step</label>
        <input id="r-next" name="next_step" maxLength={300} defaultValue={values.next_step ?? ''} className={input} />
      </div>
      <div>
        <label className={label} htmlFor="r-due">Next step due</label>
        <input id="r-due" name="next_step_due" type="date" defaultValue={values.next_step_due ?? ''} className={input} />
      </div>
      {isDirector && (
        <div>
          <label className={label} htmlFor="r-sens">Who can see it</label>
          <select id="r-sens" name="sensitivity" defaultValue={values.sensitivity ?? 'staff'} className={input}>
            <option value="staff">All staff</option>
            <option value="director">Directors (and the owner)</option>
          </select>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className={label} htmlFor="r-notes">Notes (no personal contact details here)</label>
        <textarea id="r-notes" name="notes" rows={3} defaultValue={values.notes ?? ''} className={input} />
      </div>
      <div className="sm:col-span-2">
        <button disabled={busy} className={btn}>{create ? 'Create' : 'Save'}</button>
        {msg && <span className="ml-3 text-sm text-red-700">{msg}</span>}
      </div>
    </form>
  );
}

export function PrivateForm({ id, values }: { id: string; values: Record<string, string | null> | null }) {
  const { send, msg, busy } = useSend();
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(false);
        const ok = await send(`/api/portal/crm/person/${id}/private`, 'PUT', Object.fromEntries(new FormData(e.currentTarget).entries()));
        setSaved(ok);
      }}
    >
      {([['email', 'Email'], ['phone', 'Phone'], ['address', 'Address'], ['guardian_name', 'Guardian name'], ['guardian_contact', 'Guardian contact']] as const).map(([k, l]) => (
        <div key={k}>
          <label className={label} htmlFor={`p-${k}`}>{l}</label>
          <input id={`p-${k}`} name={k} defaultValue={values?.[k] ?? ''} className={input} autoComplete="off" />
        </div>
      ))}
      <div className="sm:col-span-2">
        <button disabled={busy} className={btn}>Save contact details</button>
        {saved && <span className="ml-3 text-sm text-emerald-800">Saved</span>}
        {msg && <span className="ml-3 text-sm text-red-700">{msg}</span>}
      </div>
    </form>
  );
}

export function NoteForm({ type, id }: { type: RecordType; id: string }) {
  const { send, msg, busy } = useSend();
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        if (await send('/api/portal/crm/notes', 'POST', { type, id, verb: fd.get('verb'), summary: fd.get('summary') })) form.reset();
      }}
    >
      <div className="flex gap-2">
        <select name="verb" aria-label="What happened" className="rounded-xl border border-teal/20 bg-white px-2 py-2 text-sm">
          {NOTE_VERBS.map((v) => <option key={v} value={v}>{lbl(v)}</option>)}
        </select>
        <input name="summary" required maxLength={2000} placeholder="What happened, what was agreed" aria-label="Note" className="w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm" />
      </div>
      <button disabled={busy} className={btn}>Log it</button>
      {msg && <span className="ml-3 text-sm text-red-700">{msg}</span>}
    </form>
  );
}

export type LinkTarget = { type: string; id: string; name: string };

export function LinkForm({ fromType, fromId, targets }: { fromType: RecordType; fromId: string; targets: LinkTarget[] }) {
  const { send, msg, busy } = useSend();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const [toType, toId] = String(fd.get('to')).split(':');
        await send('/api/portal/crm/links', 'POST', { from_type: fromType, from_id: fromId, kind: fd.get('kind'), to_type: toType, to_id: toId });
      }}
    >
      <select name="kind" aria-label="Link" className="rounded-xl border border-teal/20 bg-white px-2 py-2 text-sm">
        {LINK_KINDS.map((k) => <option key={k} value={k}>{lbl(k)}</option>)}
      </select>
      <select name="to" required aria-label="Linked record" className="min-w-[12rem] flex-1 rounded-xl border border-teal/20 bg-white px-2 py-2 text-sm" defaultValue="">
        <option value="" disabled>Choose a record</option>
        {targets.map((t) => <option key={`${t.type}:${t.id}`} value={`${t.type}:${t.id}`}>{t.name} ({lbl(t.type)})</option>)}
      </select>
      <button disabled={busy} className={btn}>Link</button>
      {msg && <span className="text-sm text-red-700">{msg}</span>}
    </form>
  );
}

export function UnlinkButton({ id }: { id: string }) {
  const { send, msg } = useSend();
  return (
    <>
      <button onClick={() => send(`/api/portal/crm/links?id=${id}`, 'DELETE')} className="text-xs text-teal-soft underline">remove</button>
      {msg && <span className="ml-2 text-xs text-red-700">{msg}</span>}
    </>
  );
}

export function MergeButton({ type, keep, drop, keepName, dropName }: { type: RecordType; keep: string; drop: string; keepName: string; dropName: string }) {
  const { send, msg, busy } = useSend();
  const [done, setDone] = useState(false);
  if (done) return <span className="text-xs text-emerald-800">Sent for approval</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <button
        disabled={busy}
        onClick={async () => {
          if (!confirm(`Ask a director to merge "${dropName}" into "${keepName}"?`)) return;
          if (await send('/api/portal/crm/merge', 'POST', { type, keep, drop }, () => undefined)) setDone(true);
        }}
        className="text-xs font-semibold text-teal underline"
      >
        Merge into “{keepName}”
      </button>
      {msg && <span className="text-xs text-red-700">{msg}</span>}
    </span>
  );
}
