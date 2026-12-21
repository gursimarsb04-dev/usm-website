// Editable website blocks from Supabase `site_sections` (migration 021), with the in-repo copy as the
// fallback. Directors change a block through the approvals queue (/portal/review); approving writes the
// row and revalidates the page. If Supabase is not configured, the migration is not applied, the row is
// missing or its JSON has the wrong shape, the page renders the fallback, so it never breaks.
//
// Reads go through the same 60-second, CMS_TAG-tagged anon client as the rest of the CMS.
import { cache } from 'react';
import { cmsDb } from '@/lib/cms';
import { isSupabaseConfigured } from '@/lib/supabase-config';
import defaults from '@/lib/site-section-defaults.json';

export interface TimelineRow { when: string; what: string }
export interface FourSRow { s: string; body: string }
export interface Mission { text: string }
export interface Stat { value: string; label: string }
export interface Highlight { value: string; label: string; source: string }
export interface Pillar { name: string; line: string; body: string; proof: string; proofNote: string }

type Guard<T> = (v: unknown) => v is T;

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const rowsOf = <T>(keys: string[]) => (v: unknown): v is T[] =>
  Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every((r) => isObj(r) && keys.every((k) => isStr(r[k])));

export const SECTION_GUARDS = {
  'about/timeline': rowsOf<TimelineRow>(['when', 'what']),
  'about/four_s': rowsOf<FourSRow>(['s', 'body']),
  'about/mission': ((v: unknown) => isObj(v) && isStr(v.text)) as Guard<Mission>,
  'home/stats': rowsOf<Stat>(['value', 'label']),
  'home/highlights': rowsOf<Highlight>(['value', 'label', 'source']),
  'home/pillars': rowsOf<Pillar>(['name', 'line', 'body', 'proof', 'proofNote']),
} as const;

export type SectionId = keyof typeof SECTION_GUARDS;
type SectionType<K extends SectionId> = (typeof SECTION_GUARDS)[K] extends Guard<infer T> ? T : never;

export const SECTION_DEFAULTS = {
  'about/timeline': defaults.about.timeline,
  'about/four_s': defaults.about.four_s,
  'about/mission': defaults.about.mission,
  'home/stats': defaults.home.stats,
  'home/highlights': defaults.home.highlights,
  'home/pillars': defaults.home.pillars,
} satisfies { [K in SectionId]: SectionType<K> };

/** True when `content` has the shape the page expects for `id`. Used by the portal before proposing an edit. */
export function isValidSection(id: string, content: unknown): boolean {
  const g = (SECTION_GUARDS as Record<string, (v: unknown) => boolean>)[id];
  return Boolean(g && g(content));
}

const loadPage = cache(async (page: string): Promise<Map<string, unknown> | null> => {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await cmsDb().from('site_sections').select('section_key, content').eq('page_slug', page);
    if (error || !data) return null;
    return new Map(data.map((r: { section_key: string; content: unknown }) => [r.section_key, r.content]));
  } catch {
    return null;
  }
});

/** One block: the stored content when valid, otherwise the in-repo default. */
export async function getSection<K extends SectionId>(id: K): Promise<SectionType<K>> {
  const [page, key] = id.split('/');
  const rows = await loadPage(page);
  const stored = rows?.get(key);
  const guard = SECTION_GUARDS[id] as unknown as Guard<SectionType<K>>;
  return stored !== undefined && guard(stored) ? stored : (SECTION_DEFAULTS[id] as SectionType<K>);
}

/** Pages a block appears on, for revalidation (mirrors public.site_section_paths in migration 021). */
export function sectionPaths(page: string): string[] {
  return page === 'home' ? ['/'] : ['/' + page];
}
