// In-process cache refresh after an approval changes live content. Approvals are decided inside this
// Next.js app (/api/portal/approvals/[id]), so they call revalidateTag/revalidatePath directly; anything
// outside the app (an Edge Function, a script) uses POST /api/revalidate with REVALIDATE_SECRET instead.
import { revalidatePath, revalidateTag } from 'next/cache';
import { CMS_TAG } from '@/lib/cms';

/** Only site paths a site_sections block can appear on. */
const SAFE_PATH = /^\/([a-z0-9-]+)?$/;

export function revalidateSitePaths(paths: unknown): string[] {
  revalidateTag(CMS_TAG);
  const list = Array.isArray(paths) ? paths.filter((p): p is string => typeof p === 'string' && SAFE_PATH.test(p)) : [];
  for (const p of list) revalidatePath(p);
  return list;
}
