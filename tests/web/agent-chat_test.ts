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
