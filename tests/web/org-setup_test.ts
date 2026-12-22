import { assert, assertEquals } from 'jsr:@std/assert@1';
import { matchHeaders, parseNotionId, parseSheetId, parseSourceInput, splitHeaderRow, type HeaderRowConfig } from '../../src/lib/org-setup.ts';

const events: HeaderRowConfig = {
  layout: 'header_row', tab_rule: 'current_year',
  columns: { date: ['event date', 'date'], event: ['event name', 'event'], attendance: ['attendance'] },
  required: ['date', 'event', 'attendance'], identity: 'event', numeric: ['attendance'],
};

Deno.test('sheet and notion ids come from links or bare ids', () => {
  assertEquals(parseSheetId('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWx_yz-12/edit#gid=0'), '1AbCdEfGhIjKlMnOpQrStUvWx_yz-12');
  assertEquals(parseSheetId('1AbCdEfGhIjKlMnOpQrStUvWx'), '1AbCdEfGhIjKlMnOpQrStUvWx');
  assertEquals(parseSheetId('https://example.com/x'), null);
  assertEquals(parseNotionId('https://www.notion.so/team/Grants-0123456789abcdef0123456789ABCDEF?v=1'), '0123456789abcdef0123456789abcdef');
  assertEquals(parseNotionId('nope'), null);
});

Deno.test('headers match the way the sync matches them', () => {
  const r = matchHeaders(events, splitHeaderRow('Event  Name\tEVENT DATE\tNotes'));
  assertEquals(r.matches.map((m) => [m.field, m.header]), [['date', 'EVENT DATE'], ['event', 'Event  Name'], ['attendance', null]]);
  assertEquals(r.missing, ['attendance']);
  assertEquals(r.unused, ['Notes']);
  assertEquals(splitHeaderRow('a, b ,c'), ['a', 'b', 'c']);
});

Deno.test('a header-row source keeps the template and takes new aliases', () => {
  const r = parseSourceInput({ kind: 'sheet', key: 'events_sheet', name: 'Events', external: '1AbCdEfGhIjKlMnOpQrStUvWx',
    columns: { attendance: 'Headcount, Attendance ' }, tab_rule: 'latest_year' }, events);
  if (!r.ok) throw new Error(r.error);
  const c = r.value.config as HeaderRowConfig;
  assertEquals(c.columns.attendance, ['headcount', 'attendance']);
  assertEquals(c.columns.event, ['event name', 'event']);
  assertEquals([c.identity, c.tab_rule, c.required.length], ['event', 'latest_year', 3]);
  const bad = parseSourceInput({ kind: 'sheet', key: 'events_sheet', name: 'Events', external: '1AbCdEfGhIjKlMnOpQrStUvWx', columns: { event: ' , ' } }, events);
  assert(!bad.ok && bad.error.includes('"event"'));
});

Deno.test('positional sources need distinct column letters', () => {
  const roster = { layout: 'positional', tab_rule: 'latest_year', columns: { timestamp: 'A', ssa_name: 'B', school: 'C' }, required_any: ['school'] };
  const ok = parseSourceInput({ kind: 'sheet', key: 'chapter_roster', name: 'Roster', external: '1AbCdEfGhIjKlMnOpQrStUvWx', columns: { school: 'd' } }, roster);
  assert(ok.ok && (ok.value.config.columns as Record<string, string>).school === 'D');
  const dup = parseSourceInput({ kind: 'sheet', key: 'chapter_roster', name: 'Roster', external: '1AbCdEfGhIjKlMnOpQrStUvWx', columns: { school: 'B' } }, roster);
  assert(!dup.ok);
});

Deno.test('bad keys, names and links are refused', () => {
  assert(!parseSourceInput({ kind: 'sheet', key: 'Bad Key', name: 'x', external: '1AbCdEfGhIjKlMnOpQrStUvWx' }, events).ok);
  assert(!parseSourceInput({ kind: 'sheet', key: 'ok_key', name: '', external: '1AbCdEfGhIjKlMnOpQrStUvWx' }, events).ok);
  assert(!parseSourceInput({ kind: 'sheet', key: 'ok_key', name: 'x', external: 'not a link' }, events).ok);
  assert(!parseSourceInput({ kind: 'other', key: 'ok_key', name: 'x', external: 'x' }, events).ok);
  const n = parseSourceInput({ kind: 'notion', key: 'grants', name: 'Grants', external: '0123456789abcdef0123456789abcdef' }, null);
  assert(n.ok && n.value.external_id === '0123456789abcdef0123456789abcdef');
});
