// The chapters confirmed on USM's 2025-26 network form: the Notion
// Chapters/SSAs database, Currency = Current. Only these appear as map pins and
// in the homepage chapter band. Every other chapter keeps its own page.
//
// In Supabase they are the rows with network_status = 'active' (migration 015).
// This list is the fallback when the database is unavailable, and the source
// of the short labels used in the chapter band.
import { supabasePublic } from './supabase-public';
import { SSA_PUBLIC_COLUMNS } from './ssa-columns';
import { ssaFallbacks } from './ssa-fallback';
import type { SSA } from './types';

export const CONFIRMED_CHAPTERS: { slug: string; label: string; region: 'West Coast' | 'East Coast' | 'Midwest' | 'Texas' }[] = [
  { slug: 'csufullerton', label: 'CSU Fullerton', region: 'West Coast' },
  { slug: 'csulb', label: 'CSU Long Beach', region: 'West Coast' },
  { slug: 'csusm', label: 'CSU San Marcos', region: 'West Coast' },
  { slug: 'stanstate', label: 'Stanislaus State', region: 'West Coast' },
  { slug: 'deanza', label: 'De Anza', region: 'West Coast' },
  { slug: 'sjsu', label: 'San José State', region: 'West Coast' },
  { slug: 'santaclara', label: 'Santa Clara', region: 'West Coast' },
  { slug: 'berkeley', label: 'UC Berkeley', region: 'West Coast' },
  { slug: 'ucdavis', label: 'UC Davis', region: 'West Coast' },
  { slug: 'ucr', label: 'UC Riverside', region: 'West Coast' },
  { slug: 'ucsb', label: 'UC Santa Barbara', region: 'West Coast' },
  { slug: 'ucsc', label: 'UC Santa Cruz', region: 'West Coast' },
  { slug: 'usf', label: 'USF', region: 'West Coast' },
  { slug: 'usc', label: 'USC', region: 'West Coast' },
  { slug: 'cmu', label: 'Carnegie Mellon', region: 'East Coast' },
  { slug: 'columbia', label: 'Columbia', region: 'East Coast' },
  { slug: 'cornell', label: 'Cornell', region: 'East Coast' },
  { slug: 'njit', label: 'NJIT', region: 'East Coast' },
  { slug: 'princeton', label: 'Princeton', region: 'East Coast' },
  { slug: 'rutgers-nb', label: 'Rutgers', region: 'East Coast' },
  { slug: 'umd', label: 'Maryland', region: 'East Coast' },
  { slug: 'purdue', label: 'Purdue', region: 'Midwest' },
  { slug: 'uiuc', label: 'UIUC', region: 'Midwest' },
  { slug: 'ut-dallas', label: 'UT Dallas', region: 'Texas' },
];

const CONFIRMED_SLUGS = new Set(CONFIRMED_CHAPTERS.map((c) => c.slug));
export const isConfirmedChapter = (slug: string) => CONFIRMED_SLUGS.has(slug);

/** Confirmed chapters, public columns only (never `pin`). */
export async function getConfirmedChapters(): Promise<SSA[]> {
  let rows: SSA[] = [];
  try {
    const { data } = await supabasePublic()
      .from('ssas')
      .select(SSA_PUBLIC_COLUMNS)
      .eq('is_current', true)
      .eq('network_status', 'active')
      .neq('status', 'inactive')
      .order('name');
    rows = (data as unknown as SSA[]) ?? [];
  } catch {}
  // Before migration 015 (or with no database) fall back to the shipped roster,
  // filtered to the confirmed list, so the map never shows unconfirmed pins.
  if (rows.length === 0) rows = ssaFallbacks.filter((s) => CONFIRMED_SLUGS.has(s.slug));
  return rows;
}
