/**
 * Import INTERNAL grants + projects/tasks into Supabase.
 *
 * These files must NEVER be committed to the (possibly public) repo:
 *   grants.json, projects_tasks.json
 *
 * Usage:
 *   1. Copy the Notion export files into a local folder, e.g. data/internal/
 *      (gitignored). Do not commit that folder.
 *   2. Set env:
 *        USM_INTERNAL_DATA_DIR=/absolute/path/to/data/internal
 *        NEXT_PUBLIC_SUPABASE_URL=...
 *        SUPABASE_SERVICE_ROLE_KEY=...
 *   3. Dry-run:  npx tsx scripts/import-internal.ts --dry-run
 *      Import:   npx tsx scripts/import-internal.ts
 *
 * Mapping notes:
 *   - Grant stages from Notion are normalized into the CRM stage enum.
 *   - Null funders become "Undisclosed" (DB column is NOT NULL; individual
 *     donor names were already stripped in the export).
 *   - Owner profile UUIDs are not resolved from Notion names — owners stay null
 *     unless you pass --assign-owner=<auth-user-uuid> for all rows.
 *   - Task statuses map loosely onto todo/in_progress/done/blocked/cancelled.
 *   - No phones, personal emails, addresses, or donor records are imported.
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

type GrantRow = {
  name: string;
  funder: string | null;
  amount_usd: number | null;
  amount_note: string | null;
  deadline: string | null;
  stage: string | null;
  platform_url: string | null;
  notes: string | null;
  requirements: string | null;
};

type TaskRow = {
  title: string;
  status: string | null;
  due_date: string | null;
  project: string | null;
  notes: string | null;
};

type ProjectRow = { name: string; task_count?: number };

const STAGE_MAP: Record<string, string> = {
  research: 'research',
  selected: 'selected',
  'waiting for approval': 'waiting_approval',
  waiting_approval: 'waiting_approval',
  'draft zero': 'draft_zero',
  draft_zero: 'draft_zero',
  'consulting review': 'consulting_review',
  consulting_review: 'consulting_review',
  submitted: 'submitted',
  awarded: 'awarded',
  declined: 'declined',
  'reporting due': 'reporting_due',
  reporting_due: 'reporting_due',
};

const TASK_STATUS_MAP: Record<string, string> = {
  'to do': 'todo',
  todo: 'todo',
  'not started': 'todo',
  doing: 'in_progress',
  'in progress': 'in_progress',
  in_progress: 'in_progress',
  blocked: 'blocked',
  done: 'done',
  complete: 'done',
  completed: 'done',
  cancelled: 'cancelled',
  canceled: 'cancelled',
};

function normStage(raw: string | null): string {
  if (!raw) return 'research';
  const key = raw.trim().toLowerCase();
  return STAGE_MAP[key] ?? 'research';
}

function normTaskStatus(raw: string | null): string {
  if (!raw) return 'todo';
  const key = raw.trim().toLowerCase();
  return TASK_STATUS_MAP[key] ?? 'todo';
}

function loadJson<T>(dir: string, file: string): T {
  const path = join(dir, file);
  if (!existsSync(path)) {
    throw new Error(`Missing ${path}. Set USM_INTERNAL_DATA_DIR to a folder that contains ${file}.`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const ownerArg = process.argv.find((a) => a.startsWith('--assign-owner='));
  const assignOwner = ownerArg?.split('=')[1] || null;

  const dir = process.env.USM_INTERNAL_DATA_DIR;
  if (!dir) {
    console.error('Set USM_INTERNAL_DATA_DIR to a local folder with grants.json and projects_tasks.json');
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dry && (!url || !key || url.includes('YOUR-PROJECT') || key.includes('your-'))) {
    console.error('Need real NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or pass --dry-run)');
    process.exit(1);
  }

  const grantsFile = loadJson<{ grants: GrantRow[]; visibility?: string }>(dir, 'grants.json');
  const tasksFile = loadJson<{ projects: ProjectRow[]; tasks: TaskRow[]; visibility?: string }>(
    dir,
    'projects_tasks.json',
  );

  if (grantsFile.visibility && !/internal/i.test(grantsFile.visibility)) {
    console.warn('Warning: grants.json visibility field does not say Internal');
  }

  console.log(`Grants: ${grantsFile.grants.length}; projects: ${tasksFile.projects.length}; tasks: ${tasksFile.tasks.length}`);
  if (dry) {
    console.log('Dry run only — no writes.');
    console.log(
      'Sample grant:',
      grantsFile.grants[0]?.name,
      '→ stage',
      normStage(grantsFile.grants[0]?.stage ?? null),
    );
    console.log('Sample project:', tasksFile.projects[0]?.name);
    return;
  }

  const sb = createClient(url!, key!, { auth: { persistSession: false } });

  // Clear previous EXAMPLE ops rows so the dashboard shows real pipeline data.
  await sb.from('tasks').delete().eq('is_example', true);
  await sb.from('projects').delete().eq('is_example', true);
  await sb.from('grants').delete().eq('is_example', true);

  const grantPayload = grantsFile.grants.map((g) => {
    const noteParts = [g.notes, g.amount_note ? `Amount note: ${g.amount_note}` : null, g.requirements]
      .filter(Boolean)
      .join('\n\n');
    return {
      title: g.name,
      funder: g.funder?.trim() || 'Undisclosed',
      amount: g.amount_usd,
      deadline: g.deadline,
      platform_url: g.platform_url,
      stage: normStage(g.stage),
      notes: noteParts || null,
      owner_id: assignOwner,
      is_example: false,
      draft_zero_checklist: [
        { item: 'Create platform account', done: false },
        { item: 'Read open application', done: false },
        { item: 'Collect all questions', done: false },
        { item: 'Answer in a Google Doc', done: false },
        { item: 'Flag anything unsure', done: false },
      ],
    };
  });

  const { error: gErr, data: insertedGrants } = await sb.from('grants').insert(grantPayload).select('id, title');
  if (gErr) {
    console.error('Grant insert failed:', gErr.message);
    process.exit(1);
  }
  console.log(`Inserted ${insertedGrants?.length ?? 0} grants`);

  const projectIdByName = new Map<string, string>();
  for (const p of tasksFile.projects) {
    const { data, error } = await sb
      .from('projects')
      .insert({
        title: p.name,
        description: `Imported from Notion Tasks tab: ${p.name}`,
        status: 'active',
        owner_id: assignOwner,
        is_example: false,
      })
      .select('id, title')
      .single();
    if (error) {
      console.error('Project insert failed:', p.name, error.message);
      process.exit(1);
    }
    projectIdByName.set(p.name, data.id);
  }
  console.log(`Inserted ${projectIdByName.size} projects`);

  const taskPayload = tasksFile.tasks.map((t) => ({
    title: t.title,
    description: t.notes,
    status: normTaskStatus(t.status),
    due_date: t.due_date,
    project_id: t.project ? projectIdByName.get(t.project) ?? null : null,
    owner_id: assignOwner,
    is_example: false,
  }));

  // Batch insert tasks
  const chunk = 50;
  let inserted = 0;
  for (let i = 0; i < taskPayload.length; i += chunk) {
    const slice = taskPayload.slice(i, i + chunk);
    const { error, data } = await sb.from('tasks').insert(slice).select('id');
    if (error) {
      console.error('Task insert failed at offset', i, error.message);
      process.exit(1);
    }
    inserted += data?.length ?? 0;
  }
  console.log(`Inserted ${inserted} tasks`);
  console.log('Done. Open /dashboard/grants and /dashboard/projects.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
