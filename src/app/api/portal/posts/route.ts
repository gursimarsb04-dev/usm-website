import { NextResponse } from 'next/server';
import { badRequest, requirePortal } from '@/lib/portal-api';
import { POST_ACTIONS, type PostAction } from '@/lib/posts';
import { callPosts } from '@/lib/posts-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// POST { action: 'list' | PostAction, id?, base_copy?, note?, copy?, link?, results?, from?, to?, platform?, sikhi? }
// Passes the request to usm-marketing with the person's own access token. That function decides who
// may do what (directors, and Sikhi reviewers for posts that need their review) and writes the log.
const FIELDS = ['id', 'base_copy', 'note', 'copy', 'link', 'results', 'from', 'to', 'platform', 'sikhi'] as const;

export async function POST(req: Request) {
  const { error } = await requirePortal(['director', 'sevadaar']);
  if (error) return error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return badRequest('Invalid JSON body');
  if (b.action !== 'list' && !POST_ACTIONS.includes(b.action as PostAction)) return badRequest('Unknown action');
  const body: Record<string, unknown> = { action: b.action };
  for (const k of FIELDS) if (b[k] !== undefined) body[k] = b[k];
  const r = await callPosts<unknown>(body);
  return r.ok ? NextResponse.json(r.data) : NextResponse.json({ error: r.error }, { status: r.status });
}
