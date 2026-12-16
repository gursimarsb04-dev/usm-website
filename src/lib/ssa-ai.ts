// STUB for the "Message USM AI" panel (/ssa/ai) and the document-parsing hook
// behind the "Update this page" panel (/ssa/[slug]). No live AI is wired yet.
//
// To go live later:
//  1. stubAiReply(): call the model with the leader's message (plus chapter
//     context). A server-side (service role) job then writes `response` and
//     `status` on the user's `ai_messages` row; users cannot write those.
//  2. parseChangeRequest(): turn a plain-language request ("change our meeting
//     time to Thursdays 7pm") into { target, after } so reviewers see a real
//     before/after diff (`field_name`, `before_json`, `after_json`) in
//     `content_changes`.
//  3. parseDocumentForChanges(): same, from an uploaded document (flyer, PDF).
import type { ChapterPageContent } from '@/lib/ssa-page-content';

export function stubAiReply(_message: string): string {
  return (
    "Thanks, I've saved your message for the USM team. Live AI replies aren't switched on yet, " +
    'so a person from USM will follow up. For anything time-sensitive, use Request help.'
  );
}

export type ParsedChange = { target: string | null; after: Record<string, unknown> | null };

/** Stub: no parsing yet, so `after` stays null and a reviewer fills it in. */
export function parseChangeRequest(_text: string, _current: ChapterPageContent): ParsedChange {
  return { target: null, after: null };
}

/** Hook for uploaded documents (flyers, PDFs). Not implemented; always null. */
export function parseDocumentForChanges(_fileUrl: string): Promise<ParsedChange | null> {
  return Promise.resolve(null);
}
