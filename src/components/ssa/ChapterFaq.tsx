import type { Chapter } from '@/lib/chapters';
import FaqAccordion, { type FaqItem } from '@/components/FaqAccordion';

const linkCls = 'font-semibold text-teal underline decoration-gold underline-offset-4';

/** How to reach the chapter without exposing emails or phones. */
function contactRoute(c: Chapter): { node: React.ReactNode; text: string } | null {
  const ig = c.instagram;
  if (ig) {
    return {
      node: (
        <>
          Message the chapter on Instagram at{' '}
          <a href={ig.url} target="_blank" rel="noopener noreferrer" className={linkCls}>
            @{ig.handle}
          </a>
          .
        </>
      ),
      text: `Message the chapter on Instagram at @${ig.handle}.`,
    };
  }
  if (c.details.join_url) {
    return {
      node: (
        <>
          Use the chapter&apos;s{' '}
          <a href={c.details.join_url} target="_blank" rel="noopener noreferrer" className={linkCls}>
            join link
          </a>
          .
        </>
      ),
      text: `Use the chapter's join link.`,
    };
  }
  const link = c.research.links[0];
  if (link) {
    return {
      node: (
        <>
          Start with the chapter&apos;s{' '}
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={linkCls}>
            official listing
          </a>
          .
        </>
      ),
      text: `Start with the chapter's official listing.`,
    };
  }
  return null;
}

export function chapterFaq(c: Chapter): { items: FaqItem[]; plain: { q: string; a: string }[] } | null {
  const ask = contactRoute(c);
  if (!ask) return null;

  const meets = c.details.meets_when
    ? `The chapter lists its meetings as ${c.details.meets_when}${c.details.meets_where ? `, at ${c.details.meets_where}` : ''}.`
    : null;

  // Skip the join FAQ when a primary join button already answers it.
  const rows: { q: string; node: React.ReactNode; text: string }[] = [];

  if (!c.details.join_url) {
    rows.push({ q: `How do I join ${c.displayName}?`, node: ask.node, text: ask.text });
  }

  rows.push({
    q: 'Do I have to be Sikh to join?',
    node: <>Each chapter sets its own membership, so ask the chapter directly. {ask.node}</>,
    text: `Each chapter sets its own membership, so ask the chapter directly. ${ask.text}`,
  });

  if (!c.details.meets_when) {
    rows.push({
      q: 'When does the chapter meet?',
      node: meets ? (
        <>
          {meets} For changes, {ask.node}
        </>
      ) : (
        <>Meeting times change each term. {ask.node}</>
      ),
      text: meets ? `${meets} For changes: ${ask.text}` : `Meeting times change each term. ${ask.text}`,
    });
  }

  const trimmed = rows.slice(0, 3);
  if (!trimmed.length) return null;
  return {
    items: trimmed.map((r) => ({ q: r.q, a: r.node })),
    plain: trimmed.map((r) => ({ q: r.q, a: r.text })),
  };
}

export default function ChapterFaq({
  chapter: c,
  faq,
}: {
  chapter: Chapter;
  faq: { items: FaqItem[]; plain: { q: string; a: string }[] };
}) {
  return (
    <section>
      <h2 className="font-display text-xl font-bold text-teal">FAQ</h2>
      <div className="mt-3">
        <FaqAccordion items={faq.items} />
      </div>
    </section>
  );
}
