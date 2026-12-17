# Internal data (gitignored contents)

Put **local-only** Notion exports here before running the importer:

- `grants.json`
- `projects_tasks.json`

Copy them from the secure export location (for example the Cursor bot store
`usm-site-data/` folder). Those two files are marked internal and must not be
committed — this directory’s contents (except this README / `.gitkeep`) are
gitignored.

```bash
export USM_INTERNAL_DATA_DIR="$(pwd)/data/internal"
export NEXT_PUBLIC_SUPABASE_URL=...
export SUPABASE_SERVICE_ROLE_KEY=...
npx tsx scripts/import-internal.ts --dry-run
npx tsx scripts/import-internal.ts
```

Public seed data (chapters, events, programs) lives in `supabase/seed.sql`.
