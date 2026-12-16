import { supabasePublic } from '@/lib/supabase-public';
import { EMPTY_PAGE_CONTENT, normalizePageContent, type ChapterPageContent } from '@/lib/ssa-page-content';

/** Public read (anon key). Empty content when the table/row/env is missing. */
export async function getChapterPageContent(ssaId: string | null): Promise<ChapterPageContent> {
  if (!ssaId || !/^[0-9a-f-]{36}$/i.test(ssaId)) return EMPTY_PAGE_CONTENT;
  try {
    const { data } = await supabasePublic().from('chapter_page_content').select('*').eq('ssa_id', ssaId).maybeSingle();
    return normalizePageContent(data);
  } catch {
    return EMPTY_PAGE_CONTENT;
  }
}
