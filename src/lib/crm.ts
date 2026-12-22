// CRM field rules shared by the API routes and pages. Pure (no imports) so it is unit tested.

export type RecordType = 'person' | 'organization';

export const PERSON_KINDS = ['student', 'alum', 'donor', 'mentor', 'partner_contact', 'volunteer', 'speaker', 'other'] as const;
export const ORG_KINDS = ['funder', 'school', 'gurdwara', 'nonprofit', 'company', 'government', 'media', 'other'] as const;
export const PIPELINE_STAGES = [
  { key: 'prospect', label: 'Prospect' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'in_conversation', label: 'In conversation' },
  { key: 'committed', label: 'Committed' },
  { key: 'active', label: 'Active' },
  { key: 'lapsed', label: 'Lapsed' },
] as const;
export const LINK_KINDS = ['funder_of', 'member_of', 'contact_for', 'works_at', 'mentor_of', 'partner_of', 'about'] as const;
export const LINK_TYPES = ['person', 'organization', 'grant', 'event', 'project', 'ssa'] as const;
export const NOTE_VERBS = ['note', 'call', 'meeting', 'email'] as const;

export const TABLE: Record<RecordType, 'people' | 'organizations'> = { person: 'people', organization: 'organizations' };
export const NAME_COL: Record<RecordType, 'display_name' | 'name'> = { person: 'display_name', organization: 'name' };
export const BASE_PATH: Record<RecordType, string> = { person: '/portal/people', organization: '/portal/orgs' };

export const isRecordType = (v: unknown): v is RecordType => v === 'person' || v === 'organization';

export const label = (k: string) => k.replace(/_/g, ' ');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function parseTags(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const out = raw
    .map((t) => String(t).trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/\s+/g, '-'))
    .filter((t) => t.length > 0 && t.length <= 40);
  return Array.from(new Set(out)).slice(0, 20);
}

type Patch = Record<string, string | string[] | null>;

/**
 * Validate a create or update body for a person or organization. Only known fields pass;
 * `sensitivity` is accepted only when the caller is a director.
 */
export function cleanRecord(type: RecordType, body: Record<string, unknown>, opts: { create: boolean; director: boolean }):
  { ok: true; patch: Patch } | { ok: false; error: string } {
  const patch: Patch = {};
  const text = (k: string, max: number) => {
    if (!(k in body)) return;
    const v = typeof body[k] === 'string' ? (body[k] as string).trim() : '';
    patch[k] = v ? v.slice(0, max) : null;
  };
  const nameKey = NAME_COL[type];
  if (opts.create || nameKey in body || 'name' in body) {
    const n = String(body[nameKey] ?? body.name ?? '').trim();
    if (!n) return { ok: false, error: 'A name is required' };
    if (n.length > 200) return { ok: false, error: 'Name is too long' };
    patch[nameKey] = n;
  }
  if ('kind' in body) {
    const kinds: readonly string[] = type === 'person' ? PERSON_KINDS : ORG_KINDS;
    if (!kinds.includes(String(body.kind))) return { ok: false, error: 'Unknown kind' };
    patch.kind = String(body.kind);
  }
  if ('pipeline_stage' in body) {
    const s = body.pipeline_stage ? String(body.pipeline_stage) : '';
    if (s && !PIPELINE_STAGES.some((p) => p.key === s)) return { ok: false, error: 'Unknown pipeline stage' };
    patch.pipeline_stage = s || null;
  }
  for (const k of ['last_contact_on', 'next_step_due']) {
    if (!(k in body)) continue;
    const v = body[k] ? String(body[k]) : '';
    if (v && !YMD.test(v)) return { ok: false, error: `${label(k)} must be a date` };
    patch[k] = v || null;
  }
  if ('owner_id' in body) {
    const v = body.owner_id ? String(body.owner_id) : '';
    if (v && !isUuid(v)) return { ok: false, error: 'Bad owner' };
    patch.owner_id = v || null;
  }
  if ('tags' in body) patch.tags = parseTags(body.tags);
  text('next_step', 300);
  text('notes', 5000);
  if (type === 'organization') {
    text('website', 300);
    if (typeof patch.website === 'string' && !/^https?:\/\//i.test(patch.website)) patch.website = `https://${patch.website}`;
  }
  if ('sensitivity' in body) {
    if (!opts.director) return { ok: false, error: 'Only directors change who can see a record' };
    if (!['staff', 'director'].includes(String(body.sensitivity))) return { ok: false, error: 'Unknown visibility' };
    patch.sensitivity = String(body.sensitivity);
  }
  if (!opts.create && Object.keys(patch).length === 0) return { ok: false, error: 'Nothing to change' };
  return { ok: true, patch };
}

/** Private contact fields (person_private). */
export function cleanPrivate(body: Record<string, unknown>): Patch {
  const out: Patch = {};
  for (const [k, max] of [['email', 200], ['phone', 50], ['address', 500], ['guardian_name', 200], ['guardian_contact', 200]] as const) {
    if (!(k in body)) continue;
    const v = typeof body[k] === 'string' ? (body[k] as string).trim() : '';
    out[k] = v ? v.slice(0, max) : null;
  }
  return out;
}

/** Days since a date (YYYY-MM-DD), for "last contact 40 days ago". */
export function daysSince(ymd: string | null, today: string): number | null {
  if (!ymd) return null;
  return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(ymd + 'T00:00:00Z')) / 86_400_000);
}
