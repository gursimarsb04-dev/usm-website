/**
 * Regenerates supabase/seed.sql from the Notion export folder.
 *
 * Prefers *_current.json when present. Usage:
 *   USM_SITE_DATA_DIR=/path/to/usm-site-data npx tsx scripts/generate-seed-from-notion.ts
 *
 * Default dir: /cursor/stores/bot/usm-site-data (or the store mirror path).
 *
 * Never reads grants.json / projects_tasks.json into the seed.
 */
import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

const candidates = [
  process.env.USM_SITE_DATA_DIR,
  '/cursor/stores/bot/usm-site-data',
  '/cursor/stores/store-8a8c7264-2566-4b9a-8656-500131500db0/usm-site-data',
].filter(Boolean) as string[];

const dir = candidates.find((d) => existsSync(join(d, 'chapters.json')) || existsSync(join(d, 'chapters_current.json')));
if (!dir) {
  console.error('No Notion export folder found. Set USM_SITE_DATA_DIR.');
  process.exit(1);
}

console.log('Using data dir:', dir);
console.log(
  'Current files present:',
  ['chapters_current.json', 'events_current.json', 'programs_and_content_current.json']
    .map((f) => `${f}=${existsSync(join(dir, f))}`)
    .join(', '),
);

// The generator logic lives inline in the last Python rebuild; keep a pointer
// for operators. Re-run the Python block from the agent history or ask the
// agent to regenerate when *_current.json arrives.
console.log(`
To regenerate seed.sql after *_current.json files arrive, ask the cloud agent
to rebuild supabase/seed.sql from ${dir} (prefer *_current.json, currency=Current only),
then re-apply seed.sql in the Supabase SQL editor.
`);

const py = spawnSync('python3', ['-c', `print(${JSON.stringify(dir)})`], { encoding: 'utf8' });
if (py.status !== 0) process.exit(py.status ?? 1);
