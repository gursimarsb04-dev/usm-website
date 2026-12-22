import { assertEquals } from 'jsr:@std/assert@1';
import { cleanPrivate, cleanRecord, daysSince, parseTags } from '../../src/lib/crm.ts';

Deno.test('parseTags normalises, dedupes and caps', () => {
  assertEquals(parseTags('Law, LSAT ,law,  big firm, '), ['law', 'lsat', 'big-firm']);
  assertEquals(parseTags(['a!@#', '']), ['a']);
  assertEquals(parseTags(Array.from({ length: 30 }, (_, i) => `t${i}`)).length, 20);
});

Deno.test('cleanRecord requires a name on create and validates fields', () => {
  assertEquals(cleanRecord('person', {}, { create: true, director: false }).ok, false);
  const r = cleanRecord('person', { name: ' Sam ', kind: 'mentor', next_step_due: '2027-01-05', pipeline_stage: '' }, { create: true, director: false });
  assertEquals(r.ok && r.patch, { display_name: 'Sam', kind: 'mentor', next_step_due: '2027-01-05', pipeline_stage: null });
  assertEquals(cleanRecord('person', { kind: 'boss' }, { create: false, director: true }).ok, false);
  assertEquals(cleanRecord('person', { next_step_due: 'soon' }, { create: false, director: true }).ok, false);
  assertEquals(cleanRecord('person', {}, { create: false, director: true }).ok, false);
});

Deno.test('cleanRecord: only directors change visibility; websites get a scheme', () => {
  assertEquals(cleanRecord('organization', { sensitivity: 'director' }, { create: false, director: false }).ok, false);
  const r = cleanRecord('organization', { name: 'Fund', website: 'fund.org', sensitivity: 'director' }, { create: true, director: true });
  assertEquals(r.ok && r.patch.website, 'https://fund.org');
  assertEquals(r.ok && r.patch.name, 'Fund');
});

Deno.test('cleanPrivate keeps only contact fields', () => {
  assertEquals(cleanPrivate({ email: ' a@b.c ', phone: '', notes: 'x' }), { email: 'a@b.c', phone: null });
});

Deno.test('daysSince', () => {
  assertEquals(daysSince('2026-12-01', '2026-12-22'), 21);
  assertEquals(daysSince(null, '2026-12-22'), null);
});
