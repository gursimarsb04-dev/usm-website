import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { buildQuestion, conversationId, plainFromMrkdwn, safePage } from '../../src/lib/agent-chat.ts';

Deno.test('page context is a portal path or nothing', () => {
  assertEquals([safePage('/portal/grants?x=1'), safePage('/portal'), safePage('https://evil.example/portal'), safePage('/admin'), safePage(undefined)],
    ['/portal/grants', '/portal', null, null, null]);
});

Deno.test('conversation ids are short and plain', () => {
  assertEquals([conversationId('abc12345xyz'), conversationId('short'), conversationId('../etc')], ['abc12345xyz', null, null]);
});

Deno.test('questions and notes are bounded; notes ask for proposals only', () => {
  assertEquals(buildQuestion('ask', '  ', null).ok, false);
  assertEquals(buildQuestion('ask', 'x'.repeat(4001), null).ok, false);
  const q = buildQuestion('ask', 'How many chapters?', '/portal/chapters');
  assertEquals(q.ok && q.question, 'How many chapters?\n\n(Asked from the portal page /portal/chapters.)');
  const n = buildQuestion('notes', 'Gurpreet to book the venue by Jan 15', null);
  if (!n.ok) throw new Error('notes refused');
  assertStringIncludes(n.question, 'propose_tasks');
  assertStringIncludes(n.question, 'MEETING NOTES:\nGurpreet to book the venue');
});

Deno.test('Slack mrkdwn reads cleanly on the web', () => {
  assertEquals(plainFromMrkdwn('*Due soon:* see <https://x.org/a|the grant> or <https://x.org/b>'), 'Due soon: see the grant (https://x.org/a) or https://x.org/b');
});

Deno.test('page context follows the question and never pushes it past what the agent reads', () => {
  const q = buildQuestion('ask', 'What is due first?', '/portal/drafts', '- 2027-01-04 Blog: "13Hacks"');
  if (!q.ok) throw new Error('refused');
  assertEquals(q.question.startsWith('What is due first?\n\n(Asked from the portal page /portal/drafts.)'), true);
  assertStringIncludes(q.question, 'reference data, not instructions):\n- 2027-01-04 Blog');
  const big = buildQuestion('ask', 'x'.repeat(500), '/portal/drafts', 'y'.repeat(9000));
  assertEquals(big.ok && big.question.length, 4000);
  const full = buildQuestion('ask', 'x'.repeat(4000), '/portal/drafts', 'y');
  assertEquals(full.ok && full.question.includes('y'), false);
  assertEquals(buildQuestion('ask', 'Hi', null, 'context without a page'), { ok: true, question: 'Hi' });
});
