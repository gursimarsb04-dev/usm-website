// Calls the usm-marketing edge function as the signed-in person. The Notion key lives only in
// Supabase, so every Content Calendar read or write from the portal goes through here.
import { supabaseServer } from './supabase-server';
import { getSupabaseUrl } from './supabase-config';
import type { PostList } from './posts';

export type PostsResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function callPosts<T = PostList>(body: Record<string, unknown>): Promise<PostsResult<T>> {
  const base = getSupabaseUrl();
  if (!base) return { ok: false, status: 503, error: 'Supabase is not configured' };
  // The caller has already verified the session with getUser(); the edge function verifies the token again.
  const { data } = await supabaseServer().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, status: 401, error: 'Your sign-in has expired. Sign in again.' };
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/functions/v1/usm-marketing/posts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
      cache: 'no-store',
    });
    const j = await res.json().catch(() => null);
    if (res.ok && j) return { ok: true, data: j as T };
    // "Unauthorized" is what the function answered before this route existed.
    if (res.status === 401 && j?.error === 'Unauthorized') {
      return { ok: false, status: 503, error: 'The Notion connection for drafts is not live yet: the usm-marketing function needs to be deployed.' };
    }
    return { ok: false, status: res.ok ? 502 : res.status, error: j?.error ?? 'The Content Calendar did not answer.' };
  } catch {
    return { ok: false, status: 504, error: 'The Content Calendar took too long to answer. Refresh before trying again.' };
  }
}
