'use client';
import { useState } from 'react';
import Badge from '@/components/dashboard/Badge';
import type { Act, CardNote } from './DraftsBoard';
import { approveBlock, blanks, hasResults, per1k, postDay, RESULT_FIELDS, type Post, type PostAction, type PostInput, type PostList, type Results } from '@/lib/posts';

type Form = 'copy' | 'note' | 'link' | 'results' | null;

const btn = 'min-h-[40px] rounded-btn px-4 py-2 font-display text-sm font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${btn} bg-teal text-white hover:bg-navy-hover`;
const secondary = `${btn} border border-teal/25 bg-white text-teal hover:bg-mist`;
const quiet = 'min-h-[40px] rounded-btn px-2 text-sm font-semibold text-muted hover:text-red-700 disabled:opacity-50';
const input = 'mt-1 block w-full rounded-btn border border-teal/20 bg-white px-3 py-2 text-base text-ink sm:text-sm';

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

function when(date: string | null, today: string): { text: string; days: number | null } {
  if (!date) return { text: 'No date', days: null };
  const day = postDay(date)!;
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  const rel = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : days > 0 ? `in ${days} days` : `${-days} days ago`;
  return { text: `${dayFmt.format(new Date(`${day}T00:00:00Z`))}, ${rel}`, days };
}

export default function PostCard({ post: p, list, today, act, busy, note }: {
  post: Post;
  list: PostList;
  today: string;
  act: Act;
  busy: boolean;
  note: CardNote | null;
}) {
  const [form, setForm] = useState<Form>(null);
  const [open, setOpen] = useState(false);

  const director = list.viewer.director;
  const block = approveBlock(p, list);
  const undecided = p.status === 'Draft' || p.status === 'Idea';
  const editable = undecided || p.status === 'Approved' || p.status === 'Scheduled';
  const todo = blanks(p.copy);
  const d = when(p.date, today);
  const late = editable && d.days !== null && d.days < 0;
  const long = p.copy.length > 420 || p.copy.split('\n').length > 8;
  const score = per1k(p);

  // A form stays open when the save fails, so nothing typed is lost.
  async function run(action: PostAction, value?: PostInput) {
    if (await act(p, action, value)) setForm(null);
  }
  const toggle = (f: Form) => setForm((x) => (x === f ? null : f));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (form === 'copy') run('edit_copy', { copy: String(fd.get('copy') ?? '').trim() });
    if (form === 'note') run('request_changes', { note: String(fd.get('note') ?? '').trim() });
    if (form === 'link') run(p.status === 'Posted' ? 'set_link' : 'posted', { link: String(fd.get('link') ?? '').trim() });
    if (form === 'results') {
      const results: Results = {};
      for (const f of RESULT_FIELDS) {
        const v = String(fd.get(f.key) ?? '').trim();
        results[f.key] = v === '' ? null : Number(v);
      }
      run('results', { results });
    }
  }

  return (
    <li id={p.id} aria-busy={busy} className="min-w-0 rounded-panel border border-rule bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={`font-semibold ${late ? 'text-red-700' : 'text-ink'}`}>{d.text}</span>
        <span className="text-muted">{[p.platform, p.format].filter(Boolean).join(' ')}</span>
        {p.needs_sikhi_review && <Badge tone={undecided ? 'warn' : 'neutral'}>{undecided ? 'Sikhi review needed' : 'Sikhi content'}</Badge>}
      </div>
      <h3 className="mt-2 font-display text-lg font-bold leading-snug text-teal">{p.title}</h3>

      {form === 'copy' ? (
        <form onSubmit={submit} className="mt-3">
          <label className="text-xs font-semibold text-muted">Copy
            <textarea name="copy" defaultValue={p.copy} rows={Math.min(18, Math.max(8, p.copy.split('\n').length + 2))} maxLength={20000} required autoFocus className={input} />
          </label>
          <div className="mt-2 flex gap-2">
            <button disabled={busy} className={primary}>{busy ? 'Saving' : 'Save copy'}</button>
            <button type="button" onClick={() => setForm(null)} className={secondary}>Cancel</button>
          </div>
        </form>
      ) : p.copy ? (
        <>
          <p className={`mt-2 max-w-[70ch] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink ${long && !open ? 'line-clamp-[8]' : ''}`}>{p.copy}</p>
          {long && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 min-h-[32px] text-sm font-semibold text-brand hover:underline">
              {open ? 'Show less' : 'Show all of it'}
            </button>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">No copy yet.</p>
      )}

      {editable && todo.length > 0 && form !== 'copy' && (
        <p className="mt-3 rounded-btn bg-stone px-3 py-2 text-sm text-ink">
          <span className="font-semibold">Still to fill in:</span> {todo.slice(0, 5).join(' ')}{todo.length > 5 ? ` and ${todo.length - 5} more` : ''}
        </p>
      )}
      {p.collab && <p className="mt-2 text-sm text-muted">Collab with: {p.collab}</p>}
      {p.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted"><span className="font-semibold">Notes:</span> {p.notes}</p>}
      {hasResults(p) && (
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {RESULT_FIELDS.filter((f) => p[f.key] !== null).map((f) => (
            <div key={f.key} className="flex gap-1.5"><dt className="text-muted">{f.label}</dt><dd className="font-semibold tabular-nums">{p[f.key]!.toLocaleString('en-US')}</dd></div>
          ))}
          {score !== null && <div className="flex gap-1.5"><dt className="text-muted">Shares and saves per 1,000 reach</dt><dd className="font-semibold tabular-nums">{score.toFixed(1)}</dd></div>}
        </dl>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
        {p.asset_link && <A href={p.asset_link}>Asset</A>}
        {p.post_link && <A href={p.post_link}>Live post</A>}
        {p.tracking_link && <A href={p.tracking_link}>Tracking link</A>}
        <A href={p.url}>Open in Notion</A>
      </p>

      {form !== 'copy' && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
          {undecided && <button type="button" disabled={busy || !!block} aria-describedby={block ? `${p.id}-why` : undefined} onClick={() => run('approve')} className={primary}>Approve</button>}
          {director && p.status === 'Approved' && <button type="button" disabled={busy} onClick={() => run('schedule')} className={primary}>Mark scheduled</button>}
          {director && (p.status === 'Approved' || p.status === 'Scheduled') && <button type="button" disabled={busy} aria-expanded={form === 'link'} onClick={() => toggle('link')} className={p.status === 'Scheduled' ? primary : secondary}>Mark posted</button>}
          {director && p.status === 'Posted' && <button type="button" disabled={busy} aria-expanded={form === 'results'} onClick={() => toggle('results')} className={hasResults(p) ? secondary : primary}>{hasResults(p) ? 'Update results' : 'Log results'}</button>}
          {director && p.status === 'Posted' && <button type="button" disabled={busy} aria-expanded={form === 'link'} onClick={() => toggle('link')} className={secondary}>{p.post_link ? 'Change link' : 'Add link'}</button>}
          {editable && (director || (undecided && p.needs_sikhi_review)) && <button type="button" disabled={busy} aria-expanded={form === 'note'} onClick={() => toggle('note')} className={secondary}>Request changes</button>}
          {director && editable && <button type="button" disabled={busy} onClick={() => toggle('copy')} className={secondary}>Edit copy</button>}
          {director && p.status === 'Dropped' && <button type="button" disabled={busy} onClick={() => run('restore')} className={secondary}>Move back to Draft</button>}
          {director && editable && <button type="button" disabled={busy} onClick={() => run('drop')} className={quiet}>Drop</button>}
        </div>
      )}
      {undecided && block && <p id={`${p.id}-why`} className="mt-2 max-w-[65ch] text-sm text-muted">{block}</p>}

      {form === 'note' && (
        <form onSubmit={submit} className="mt-3">
          <label className="text-xs font-semibold text-muted">What should change?
            <textarea name="note" rows={3} maxLength={1000} required autoFocus className={input} />
          </label>
          <p className="mt-1 text-xs text-muted">Saved in the row&apos;s notes in Notion, and the post goes back to Draft.</p>
          <Submit busy={busy} label="Send back" cancel={() => setForm(null)} />
        </form>
      )}
      {form === 'link' && (
        <form onSubmit={submit} className="mt-3">
          <label className="text-xs font-semibold text-muted">Post link{p.status === 'Posted' ? '' : ' (you can add it later)'}
            <input name="link" type="url" inputMode="url" defaultValue={p.post_link ?? ''} placeholder="https://" autoFocus className={input} />
          </label>
          <Submit busy={busy} label={p.status === 'Posted' ? 'Save link' : 'Mark posted'} cancel={() => setForm(null)} />
        </form>
      )}
      {form === 'results' && (
        <form onSubmit={submit} className="mt-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {RESULT_FIELDS.map((f, i) => (
              <label key={f.key} className="text-xs font-semibold text-muted">{f.label}
                <input name={f.key} type="number" inputMode="numeric" min={0} step={1} defaultValue={p[f.key] ?? ''} autoFocus={i === 0} className={input} />
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">Leave a box empty if you do not have that number.</p>
          <Submit busy={busy} label="Save results" cancel={() => setForm(null)} />
        </form>
      )}
      <div aria-live="polite">
        {note && <p className={`mt-3 text-sm ${note.ok ? 'text-ink' : 'text-red-700'}`}>{note.text}</p>}
      </div>
    </li>
  );
}

function A({ href, children }: { href: string; children: React.ReactNode }) {
  if (!/^https?:\/\//i.test(href)) return null;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand hover:text-brand-hover hover:underline">{children}</a>;
}

function Submit({ busy, label, cancel }: { busy: boolean; label: string; cancel: () => void }) {
  return (
    <div className="mt-2 flex gap-2">
      <button disabled={busy} className={primary}>{busy ? 'Saving' : label}</button>
      <button type="button" onClick={cancel} className={secondary}>Cancel</button>
    </div>
  );
}
