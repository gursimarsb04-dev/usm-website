# Second Brain answer evals

The offline suite covers routing, model requests, typed fields, role and filter checks, aggregate completeness, conflicting attendance, unknowns and citation reuse. It uses synthetic records. From the repository root run

```sh
DENO_NO_PACKAGE_JSON=1 npx -y deno@2.1.4 test --node-modules-dir=none -A supabase/functions/tests/answers_eval/
```

## After deployment

Apply 031 once, then deploy second-brain-notion-sync, second-brain-slack, usm-agent, usm-mcp, usm-marketing and usm-summaries with their existing auth settings. The five-minute sync uses a new automation_state key, notion_sync_v2. It starts a fresh backfill. Wait for ready:events, ready:chapters, ready:grants, ready:funders, ready:meetings, ready:tasks and ready:assets before evaluating coverage. A single page gets three attempts. Check automation_runs.detail.skipped for page IDs that need attention. After backfill, totals carry a caveat with the skipped page count until those pages sync. Weekly full scans include document-only sources. Cleanup requires a row to be absent from two clean, nonempty full scans.

Migration 031 also adds summary retries. Failed summaries wait one hour, four hours, then a day. Four failures pause retries until the source changes.

Record lists show up to 12 matches and disclose the total when truncated. Results can be partial during backfill. Aggregates over 1,000 matches, incomplete sums and unpopulated mirrors require narrower filters or confirmation.

Use an existing USM director profile for the live checks. Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ANSWERS_EVAL_PROFILE_ID in the environment. Keep the key out of browser code and logs.

```sh
DENO_NO_PACKAGE_JSON=1 npx -y deno@2.1.4 run --node-modules-dir=none --allow-env --allow-net supabase/functions/tests/answers_eval/live.ts
```

The live script makes paid requests to the legacy portal path. It logs runs and tool usage. It does not send Slack messages, stage edits, invoke managed agents or write to Drive. It prints pass/fail checks without printing responses. These are regression checks for observable citations and wording. A passing result cannot certify the correctness of changing source data. Review the underlying records when a figure changes.
