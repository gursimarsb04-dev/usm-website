// Server-side loaders for CRM pages. Always the signed-in client: RLS decides visibility.
import { portalDb, safeQuery } from './portal';
import { NAME_COL, TABLE, type RecordType } from './crm';

export async function loadStaff(): Promise<{ id: string; name: string }[]> {
  const { data } = await safeQuery<{ id: string; full_name: string | null }>(
    portalDb().from('profiles').select('id, full_name').in('role', ['director', 'usm_admin', 'sevadaar']).order('full_name'),
  );
  return data.map((p) => ({ id: p.id, name: p.full_name || 'Unnamed' }));
}

const NAME_SOURCES: Record<string, { table: string; col: string }> = {
  person: { table: 'people', col: 'display_name' },
  organization: { table: 'organizations', col: 'name' },
  grant: { table: 'grants', col: 'title' },
  event: { table: 'events', col: 'title' },
  project: { table: 'projects', col: 'title' },
  ssa: { table: 'ssas', col: 'name' },
};

export const HREF: Record<string, (id: string) => string> = {
  person: (id) => `/portal/people/${id}`,
  organization: (id) => `/portal/orgs/${id}`,
  grant: (id) => `/portal/grants/${id}`,
  project: (id) => `/portal/projects/${id}`,
  event: () => '/events',
  ssa: () => '/portal/chapters',
};

/** Names for a mixed list of {type, id}. Records the caller cannot see come back unnamed. */
export async function resolveNames(refs: { type: string; id: string }[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const byType = new Map<string, string[]>();
  for (const r of refs) byType.set(r.type, [...(byType.get(r.type) ?? []), r.id]);
  await Promise.all(
    Array.from(byType.entries()).map(async ([type, ids]) => {
      const src = NAME_SOURCES[type];
      if (!src) return;
      const { data } = await safeQuery<Record<string, string>>(portalDb().from(src.table).select(`id, ${src.col}`).in('id', Array.from(new Set(ids))));
      for (const row of data) out[`${type}:${row.id}`] = row[src.col];
    }),
  );
  return out;
}

export type Rel = { id: string; from_type: string; from_id: string; kind: string; to_type: string; to_id: string; note: string | null; created_by: string | null };

export async function loadRecord(type: RecordType, id: string) {
  const db = portalDb();
  const { data: rec } = await db.from(TABLE[type]).select('*').eq('id', id).maybeSingle();
  if (!rec) return null;
  const [links, activity, priv, grants] = await Promise.all([
    safeQuery<Rel>(db.from('relationships').select('id, from_type, from_id, kind, to_type, to_id, note, created_by')
      .or(`and(from_type.eq.${type},from_id.eq.${id}),and(to_type.eq.${type},to_id.eq.${id})`).limit(200)),
    safeQuery<{ id: string; verb: string; summary: string; created_at: string; actor_id: string | null }>(
      db.from('activity').select('id, verb, summary, created_at, actor_id').eq('subject_type', type).eq('subject_id', id)
        .order('created_at', { ascending: false }).limit(50)),
    type === 'person'
      ? safeQuery<Record<string, string | null>>(db.from('person_private').select('email, phone, address, guardian_name, guardian_contact').eq('person_id', id))
      : Promise.resolve({ data: [], error: null }),
    type === 'organization'
      ? safeQuery<{ id: string; title: string; stage: string; amount: number | null; deadline: string | null }>(
          db.from('grants').select('id, title, stage, amount, deadline').eq('organization_id', id).order('deadline', { ascending: false }))
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Gifts are directors-only (RLS); for anyone else this returns nothing.
  let gifts: { total: number; count: number; last: string | null } | null = null;
  if (rec.donor_id) {
    const { data } = await safeQuery<{ amount: number; gift_date: string }>(db.from('gifts').select('amount, gift_date').eq('donor_id', rec.donor_id));
    if (data.length) {
      gifts = {
        total: data.reduce((s, g) => s + Number(g.amount), 0),
        count: data.length,
        last: data.map((g) => g.gift_date).sort().pop() ?? null,
      };
    }
  }
  const refs = links.data.flatMap((l) => [{ type: l.from_type, id: l.from_id }, { type: l.to_type, id: l.to_id }]);
  const names = await resolveNames(refs);
  return {
    rec: rec as Record<string, any>,
    name: rec[NAME_COL[type]] as string,
    links: links.data,
    names,
    activity: activity.data,
    /** null = the caller cannot read private fields (or none saved and not allowed). */
    priv: priv.data[0] ?? null,
    grants: grants.data,
    gifts,
  };
}

/** Records to offer in the "link to" picker. */
export async function linkTargets(excludeType: string, excludeId: string) {
  const db = portalDb();
  const [people, orgs, grants, ssas, projects] = await Promise.all([
    safeQuery<{ id: string; display_name: string }>(db.from('people').select('id, display_name').order('display_name').limit(500)),
    safeQuery<{ id: string; name: string }>(db.from('organizations').select('id, name').order('name').limit(500)),
    safeQuery<{ id: string; title: string }>(db.from('grants').select('id, title').eq('is_example', false).order('title').limit(300)),
    safeQuery<{ id: string; name: string }>(db.from('ssas').select('id, name').eq('is_current', true).order('name')),
    safeQuery<{ id: string; title: string }>(db.from('projects').select('id, title').neq('status', 'cancelled').order('title').limit(200)),
  ]);
  return [
    ...people.data.map((p) => ({ type: 'person', id: p.id, name: p.display_name })),
    ...orgs.data.map((o) => ({ type: 'organization', id: o.id, name: o.name })),
    ...grants.data.map((g) => ({ type: 'grant', id: g.id, name: g.title })),
    ...ssas.data.map((s) => ({ type: 'ssa', id: s.id, name: s.name })),
    ...projects.data.map((p) => ({ type: 'project', id: p.id, name: p.title })),
  ].filter((t) => !(t.type === excludeType && t.id === excludeId));
}
