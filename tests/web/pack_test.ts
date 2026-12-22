import { assert, assertEquals } from 'jsr:@std/assert@1';
import { validateSpec } from '../../src/lib/dashboard-spec.ts';
import { checkPack } from '../../scripts/install-pack.ts';
import { LEFTOVER, neutralize } from '../../scripts/export-pack.ts';

const pack = JSON.parse(await Deno.readTextFile(new URL('../../templates/nonprofit-ops/pack.json', import.meta.url)));
const SCHEMA_IDS = /"(ssa_id|ssa_leader|usm_admin|ssa_name)"/g;

Deno.test('the pack is installable and carries no Sheet IDs', () => {
  assertEquals(checkPack(pack), null);
  assertEquals(checkPack({ ...pack, version: 2 }), 'not a nonprofit-ops v1 pack');
  assertEquals(checkPack({ ...pack, source_templates: [{ external_id: 'x' }] }), 'a pack must not carry Sheet IDs');
});

Deno.test('the pack names nothing specific to USM (apart from schema identifiers)', () => {
  const text = JSON.stringify(pack).replace(SCHEMA_IDS, '""');
  assert(!LEFTOVER.test(text), 'found: ' + text.match(new RegExp('.{40}' + LEFTOVER.source + '.{40}'))?.[0]);
  assert(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(text), 'no email addresses');
  assertEquals(neutralize('USM\'s SSAs and the USM Events sheet'), 'the organization\'s chapters and the Events sheet');
});

Deno.test('everything in the pack refers to something in the pack', () => {
  const metrics = new Set(pack.metrics.map((m: { key: string }) => m.key));
  assertEquals(metrics.size, pack.metrics.length, 'metric keys are unique');
  const sources = new Set(pack.source_templates.map((s: { key: string }) => s.key));
  for (const m of pack.metrics) if (m.source_kind === 'sheet') assert(sources.has(m.source_key), `${m.key} has a source template`);
  for (const a of pack.alert_rules) assert(metrics.has(a.metric_key), `${a.name} uses a pack metric`);
  for (const d of pack.dashboards) {
    const v = validateSpec(d.spec);
    assert(v.ok, `${d.slug} spec is valid`);
    if (v.ok) for (const w of v.spec.widgets) assert(metrics.has(w.metric), `${d.slug} widget ${w.metric} is in the pack`);
  }
  for (const p of pack.playbooks) assert(p.steps.length > 0, `${p.slug} has steps`);
  assert(pack.skills.every((s: { body: string }) => s.body.length > 20), 'skills have bodies');
  assert(!pack.skills.some((s: { name: string }) => s.name === 'usm-voice' || s.name === 'sikhi-gate'), 'org-specific skills stay out');
});
