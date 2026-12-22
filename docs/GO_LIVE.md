# Going live: Stage 1 to Phase 5

Everything below was built and tested on throwaway databases, local builds and Vercel previews.
**None of it has been applied to the live Supabase project, deployed or posted to Slack.**
This page lists every step in order. It combines the checklists from PRs #25–#32.

Project: `gbbppehxwtbfmxvjlada`. Before step 1, back up the database (Dashboard → Database → Backups) so it can be rolled back.

## 1. Database (in order, one at a time)

| Migration | What it adds | Check after |
|---|---|---|
| `021_metrics_sections_approvals.sql` | orgs, sources, metrics, site sections, one approvals queue | `select count(*) from metric_definitions;` → 9 or more |
| `022_dashboards.sql` | dashboards as specs, chapter health, verified metrics | `/portal` loads for a director |
| `023_work.sql` | playbooks, My week, handover | three draft playbooks in `/portal/playbooks` |
| `024_crm.sql` | people, organizations, links, timeline (backfills from donors and funders) | `select * from find_duplicates('organization');` |
| `025_actions.sql` | more approval kinds, gap metrics, alert rules, share links | `/portal/admin/alerts` lists 4 rules, all off |
| `026_agent.sql` | agent settings, policies, run log, Slack mapping | `/portal/admin/agent` shows runtime **Legacy** |
| `027_coworker.sql` | task and skill proposals, summaries, routine profile | `select count(*) from record_summaries;` = people + orgs |
| `028_orgs.sql` | org isolation, template packs | `select current_org();` as a director = USM's id |

Each migration is safe to re-run. `scripts/db-test.sh` runs all of them, and every test, on a scratch Postgres. Run it before applying anything:

```bash
scripts/db-test.sh
```

## 2. Secrets (Supabase → Edge Functions → Secrets)

Already set from before: `ANTHROPIC_API_KEY`, `CRON_SECRET`, Slack and Google service-account secrets.

- `AGENT_RUN_TOKEN_SECRET`: 32+ random characters. It must be the same on `usm-mcp` and `usm-agent`.
- `USM_MCP_URL`: `https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/usm-mcp`
- `SITE_URL`: the public site, used for links in Slack.
- Optional: `SLACK_LEADERSHIP_PULSE_CHANNEL_ID` (otherwise data alerts go to `SLACK_RHYTHMS_CHANNEL_ID`), and `USM_SUMMARY_MODEL` (default `claude-haiku-5-5`).
- Leave `AGENT_RUNTIME` and `AGENT_ROUTINES` **unset** until step 6.

## 3. Edge Functions

```bash
supabase functions deploy usm-metrics --no-verify-jwt
```
```bash
supabase functions deploy second-brain-rhythms --no-verify-jwt
```
```bash
supabase functions deploy usm-mcp --no-verify-jwt
```
```bash
supabase functions deploy usm-summaries --no-verify-jwt
```
```bash
supabase functions deploy usm-agent
```
```bash
supabase functions deploy second-brain-slack
```

The Vault secrets `project_url` and `cron_secret` from 019 drive the schedules: metrics, alerts and summaries. Then do a dry run:

```bash
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/usm-metrics?job=sheets&dry_run=true" -H "x-cron-secret: $CRON_SECRET"
```

## 4. Vercel

- Set `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SITE_URL`. Share links and the Ask page need both.
- Set `REVALIDATE_SECRET`.
- After a week on the new login: remove `ADMIN_USERNAME`/`ADMIN_PASSWORD`, then drop `admin_config`. `ssas.pin` is unused.

## 5. People and settings (in the portal)

1. Name the Sikhi reviewers:
   ```sql
   insert into public.approval_reviewers (profile_id) values ('<profile uuid>');
   ```
2. Give every chapter leader `role = 'ssa_leader'` and `ssa_id`. The PIN no longer signs anyone in.
3. Review and publish the three playbooks. Add `role_assignments` (for example `grant_lead`).
4. Fill in the owners in `source_registry` (it shows on `/portal/start`).
5. Turn on the alert rules you want at `/portal/admin/alerts`.

## 6. The agent (optional; nothing changes until you do this)

1. Run `cd agent && ant apply`. Paste the `agent_…` and `env_…` IDs into Admin → Agent. Opus 5.6 needs 30-day data retention; under zero data retention, pick Opus 5.5.
2. Link staff Slack member IDs in Admin → Agent.
3. Run the cost spike (`agent/README.md`) and compare its answers with the legacy bot.
4. Switch it on in one channel first: add a channel setting set to Managed, plus `AGENT_RUNTIME=managed`.
5. Choose who scheduled posts run as (Admin → Agent). Then set `AGENT_ROUTINES=leadership_pulse` on `second-brain-rhythms`, one job at a time, and check `slack_rhythm_runs.detail.written_by`.
6. After an approved skill change: run `scripts/sync-skills.ts`, review and commit the diff, then `ant apply`.

The budget guard sends new questions to the legacy bot at 80% of the monthly budget and stops at 100%.

## 7. A second organization (only when there is one)

```bash
deno run -A scripts/install-pack.ts --slug their-org --name "Their Org" --director <profile uuid>
```

Their director then opens `/portal/setup`, connects their Sheets, and proposes turning on the starter metrics. Limits, plainly:

- They see none of USM's data and USM sees none of theirs. `supabase/tests/028_orgs_test.sql` checks every table.
- Tables from before 021 (grants, chapters, events, donors and others) are still USM-only. So the SQL metrics that count them, the agent and Slack alerts stay USM-only for now. Their Sheet metrics work.
- There is no billing, no self-serve sign-up and no per-org Slack yet.

## Rolling back

- **Agent:** unset `AGENT_RUNTIME`; the legacy bot answers.
- **Scheduled posts:** unset `AGENT_ROUTINES`; the templates post.
- **Data:** every approved change has Revert in `/portal/review`.
- **A migration:** restore the backup from the top of this page. No migration drops a table or deletes existing rows when it runs. The only `delete`s in them are inside approval apply and revert functions, and 024's backfill only adds rows.
