import type { SupabaseClient } from '@supabase/supabase-js';
import { supabasePublic } from '@/lib/supabase-public';
import { EMPTY_PAGE_CONTENT, normalizePageContent, type ChapterPageContent } from '@/lib/ssa-page-content';

// The anon key cannot read `leaders` (migration 014), so a public read selects
// the other columns explicitly. Pass a signed-in client (e.g. a chapter
// leader's) to include `leaders` where RLS allows it.
const PUBLIC_COLUMNS = 'about, join_url, socials';

/** Chapter landing fields. Empty content when the table/row/env is missing. */
export async function getChapterPageContent(
  ssaId: string | null,
  client?: SupabaseClient,
): Promise<ChapterPageContent> {
  if (!ssaId || !/^[0-9a-f-]{36}$/i.test(ssaId)) return EMPTY_PAGE_CONTENT;
  try {
    const sb = client ?? supabasePublic();
    const { data } = await sb
      .from('chapter_page_content')
      .select(client ? 'about, join_url, socials, leaders' : PUBLIC_COLUMNS)
      .eq('ssa_id', ssaId)
      .maybeSingle();
    return normalizePageContent(data as Record<string, unknown> | null);
  } catch {
    return EMPTY_PAGE_CONTENT;
  }
}
