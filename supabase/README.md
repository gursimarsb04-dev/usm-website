# Supabase

## Apply order

Run in the Supabase SQL Editor, or with `supabase db push`.

1. **Migrations**, in this order. `007` has to run before `002`, because `002` grants column access on columns that `007` adds.
   `001` -> `007` -> `002` -> `003` -> `004` -> `005` -> `006` -> `008` -> `009` -> `010` -> `011` -> `012` -> `013` -> `014` -> `015` -> `016` -> `017` -> `018` -> `019` -> `020` -> `021`
   - `011` — roles, content tables, grants CRM, audit log, RLS
   - `012` — `year` + `is_current` on content tables; public RLS requires `is_current`
   - `013` — portal v1: ssa_id guard, approved-only event reads, apply/revert, inbox views, resources, site_settings
2. **Seed**, after all migrations: `seed.sql`. It is safe to re-run.
   Public content is regenerated from the year-tagged Notion export: `chapters_current.json` (24), `events_current.json` (7 planned), and `programs_and_content_current.json`, plus non-current rows kept with `is_current = false` and `year` filled. Public copy uses **43 SSAs**. Sacramento Langar Seva is Outdated (`is_current = false`). Operational placeholders (grants/tasks/AI queue) are marked `-- EXAMPLE` / `is_example = true`.
   **Do not** put real grants/projects into seed — import locally via `scripts/import-internal.ts` and `data/internal/` (gitignored).

`seed_all_ssas.sql`, `seed_ca_chapters.sql` and `seed_example.sql` are older standalone seeds. Prefer `seed.sql` for a fresh project.

## First director

Sign up once through the portal, then run:

```sql
update public.profiles set role = 'director' where id = 'YOUR-AUTH-USER-UUID';
```

## Roles

| Role         | Access |
|--------------|--------|
| `director`   | Everything. `usm_admin` is a legacy alias, and `011` migrates existing admins to `director`. |
| `sevadaar`   | Reads and edits only the grants, tasks and help requests assigned to them. Reads all content, including drafts. |
| `ssa_leader` | Their own chapter only: events, landing-page content, help requests. This is still the default role for new signups. |
| `viewer`     | Signed in, with no write access. |

Helpers: `my_role()`, `is_admin()`, `is_director()`, `is_sevadaar()`, `is_ssa_leader()`, `is_staff()`, `my_ssa()`.
Only a director can change a profile's `role`. A trigger blocks self-promotion.

## Access summary

- **Public read**, published rows only: `page_sections`, `announcements` (also within their start and end window), `faqs`, `programs_content`, `team_members`. `chapter_page_content` is public read for all rows.
- **Directors only**: `donors`, `gifts`, `email_list_segments`. `anon` has no table privileges on these. `newsletter_subscribers` is already directors-only from `003`.
- **Audit log**: AI edits go in `content_changes` with `source = 'ai'` and `approved = null` (pending). The server writes them with the service role. A director approves or rejects them.
- `team_members` holds names, titles and bios only. Never add contact details.

## Slack bot: `@USM Second Brain` (`functions/second-brain-slack`)

The Second Brain tables (`second_brain_sources`, `second_brain_chunks`) and `match_second_brain_chunks` were created directly on the live project. `second_brain_schema_snapshot.sql` is a read-only reference of that schema, not a migration. `017` adds the bot's own tables (thread tracking, event dedup, saved outputs, staged website updates, review flags). It is additive and safe to re-run. **Apply `017` before deploying the v2 function.**

| File | Role |
|------|------|
| `index.ts` | HTTP entry: Events API + Interactivity (`block_actions`), signature check, retry drop, `waitUntil` |
| `slack.ts` | Web API calls, reactions, `conversations.replies` thread history, card posting with plain-text fallback |
| `retrieval.ts` | Current + verified-first retrieval on `match_second_brain_chunks`; Outdated only for history questions |
| `llm.ts` / `prompt.ts` | Claude calls (structured JSON), bounded tool loop (max 4 tool rounds, wall-clock budget), USM rules, the 4 director workflows |
| `google.ts` / `tools.ts` | Read-only Google Drive + Sheets (service-account JWT via Web Crypto) and the tools the model can call: `search_drive`, `list_drive_folder`, `read_sheet`, `read_drive_doc`, `check_existing_grants`, plus Anthropic `web_search` for grant discovery |
| `answer.ts` / `evidence.ts` | Shared Slack and legacy portal Ask pipeline. `query_records` reads the private mirror, `get_metric` reads approved USM snapshots, and `search_docs` searches the hybrid index. |
| `memory.ts` | Thread citation memory: each reply's exact numbered sources are stored in `second_brain_saved_outputs.metadata.source_map` and reloaded on threaded follow-ups, so `[7]` keeps meaning the same excerpt |
| `grant-discovery.ts` | Grant-discovery detection and duplicate filtering against `public.grants` + Second Brain grant records |
| `cards.ts` | Block Kit cards, buttons, Sources + Trust footer, help menu |
| `files.ts` / `pii.ts` | #braindump .txt/.md/.pdf ingestion and PII redaction |
| `brain.ts` | Shared with `second-brain-ingest` / `second-brain-search`. Keep the three copies identical |

Deploy: `supabase functions deploy second-brain-slack --no-verify-jwt` (Slack calls it without a Supabase JWT).
Tests: `DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/`

Secrets used: `ANTHROPIC_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_BRAINDUMP_CHANNEL_ID`, `DIRECTOR_DASHBOARD_URL`. Optional:
- `SECOND_BRAIN_DRAFT_MODEL` (default `claude-opus-5-5`), `SECOND_BRAIN_DRAFT_EFFORT` (default `medium`), `SECOND_BRAIN_FAST_MODEL` (default `claude-haiku-5-5`). Summaries use `USM_SUMMARY_MODEL` (default `claude-sonnet-5-5`).
- `GOOGLE_SERVICE_ACCOUNT_JSON`: the full JSON key of a read-only Google Cloud service account. Unset means no Drive/Sheets tools (Notion search still works). Share Drive folders/sheets with the service account's email as Viewer.
- `SECOND_BRAIN_TOOL_BUDGET_MS` (default `60000`): wall-clock budget for the tool phase of one reply; after it the model answers with what it has.
- `SLACK_DIRECTOR_USER_IDS`: comma-separated Slack user IDs allowed to press Save / Approve / Flag. Unset means anyone in the workspace can use those buttons. Mirror access requires a listed Slack director or a linked USM director/admin profile.

Slack app needs: bot events `app_mention`, `message.channels` (plus `message.groups` / `message.im` for private channels and DMs), Interactivity on the same URL, and scopes `chat:write`, `reactions:write`, `files:read`, `channels:history` (plus `groups:history` / `im:history`). Optional `files:write` lets the bot attach a preview of a Drive photo; without it the card still links to the photo in Drive.

## Slack rhythms: `functions/second-brain-rhythms` + `019`

Three scheduled posts in Slack, from pg_cron through pg_net:

| Job | When (America/New_York) | Cron (UTC) | Run key |
|-----|-------------------------|------------|---------|
| `leadership_pulse` | Mondays 9:00 AM | `0 13,14 * * 1` | `leadership_pulse:<Monday date>` |
| `event_countdown` | Daily 9:00 AM | `0 13,14 * * *` | `event_countdown:<event id>:<milestone>d` |
| `freshness_sweeper` | Wednesdays 10:00 AM | `0 14,15 * * 3` | `freshness_sweeper:<Wednesday date>` |

- **How it runs.** Each job fires at both UTC hours, which covers EDT and EST. The function checks the New York clock: the run inside the window posts, and the other returns `skipped`. `slack_rhythm_runs` logs every run. Its unique index on `run_key` where `status = 'sent'` means one post per key.
- **Leadership Pulse** covers:
  - 7-day intake counts against the prior 7 days, for `ssa_applications`, `support_requests`, `registrations`, `network_signups`, `program_interest` and `affiliation_requests`, plus `newsletter_subscribers` and `form_responses` when they exist
  - staged website update counts, and up to 5 pending summaries
  - Second Brain cards generated and saved, and open review flags
  - events in the next 30 days, with pending ones marked
- **Event Countdown** posts at 30, 14, 7, 3 and 1 New York calendar days before an event.
  - Eligible events are current, not rejected and not archived: approved events, pending national events (no chapter), and `show_in_catalog` rows.
  - If a day is missed, the milestone still posts late, with the real number of days left. Each milestone posts once.
  - The same title on the same day counts once.
- **Freshness Sweeper** is read-only. It lists:
  - Unknown-currency sources, grouped by `notion_database`
  - open review flags
  - Current sources older than 180 days, aged by `captured_at`, else `updated_at`, else `last_synced_at`
- **Privacy.** Posts carry counts and categories only. Free text (event titles and locations, staged summaries, source titles) is PII-scrubbed and has every email removed. Braindump sources are shown as "Braindump capture", not by title. A failed query shows "unavailable", never 0.
- **Auth.** The `x-cron-secret` header must equal `CRON_SECRET` (constant-time compare). The function returns 503 when the secret is unset and 401 on a mismatch.
- **Query params.**
  - `?job=` picks one job. Without it, the function runs every job that is due.
  - `?dry_run=true` returns the Block Kit JSON and posts nothing.
  - `?force=true` ignores the time window. Dedup still applies.

Secrets: `CRON_SECRET` and `SLACK_RHYTHMS_CHANNEL_ID`, which falls back to `SLACK_BRAINDUMP_CHANNEL_ID`. `SLACK_BOT_TOKEN` is shared with the bot. `SITE_URL` is optional (default `https://unitedsikhmovement.org`) and is used for relative registration links.
Vault (read by `public.invoke_slack_rhythm`): `project_url` and `cron_secret`, where `cron_secret` has the same value as `CRON_SECRET`.

Deploy:
1. Apply `019`.
2. Set the secrets: `supabase secrets set CRON_SECRET=... SLACK_RHYTHMS_CHANNEL_ID=...`
3. Deploy the function: `supabase functions deploy second-brain-rhythms --no-verify-jwt`
4. Add the two Vault entries.
5. Verify the jobs: `select jobname, schedule from cron.job where jobname like 'slack_rhythm_%'`

The full checklist is at the bottom of `migrations/019_slack_rhythms_cron.sql`.

Dry run:

```bash
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=leadership_pulse&dry_run=true" -H "x-cron-secret: $CRON_SECRET"
```

## Grants command (Phase 1): `020` + `functions/second-brain-grants-sync`

- **Notion -> Supabase sync** (`second-brain-grants-sync`, `--no-verify-jwt`, header `x-cron-secret`, `?dry_run=true`). Reads the Notion Grants data source `438ba3cd3947818497ac000bb112dd76` and upserts `public.grants` on dashless `notion_page_id`.
  - It never reads `Owner`.
  - It never deletes rows.
  - It never overwrites a stage that was moved in the portal or Slack since `notion_last_synced_at`.
  - Notes are written only when the row is first created.
  - `deadline` comes from the Notion `Deadline` date, or from Notes wording with exactly one full month-day-year date. A year is never inferred. Other deadline wording goes to `deadline_raw` with `deadline_needs_review = true`.
- **`#grants` jobs** in `second-brain-rhythms`: `grants_deadline_countdown` (daily, 9 AM ET) and `grants_weekly_digest` (Mondays, 10 AM ET). They post only to `SLACK_GRANTS_CHANNEL_ID`, with no fallback channel.
- **Grant buttons** in `second-brain-slack`:
  - Any member of `#grants` can use Draft LOI, Shorten to 250, Pull Portal Questions and Open in Portal.
  - Directors only (`SLACK_DIRECTOR_USER_IDS`): Move Stage, Sync to Notion, Add to Pipeline, Skip, Checklist, Save to Second Brain.
  - Outside `#grants`, everything is director-only, as before.
- **App Home** in `second-brain-slack`: directors see live counts, and everyone else sees a short help view.
- **`/portal/command`**: a director-only command center that shows counts only.

Secrets: `NOTION_API_KEY` (a Notion internal integration with read and update access to the Grants and Funders & Partners databases), `SLACK_GRANTS_CHANNEL_ID`, and `CRON_SECRET`.

The full deploy checklist is at the bottom of `migrations/020_grants_command_phase1.sql`.

Dry runs:

```bash
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-grants-sync?dry_run=true" -H "x-cron-secret: $CRON_SECRET"
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=grants_deadline_countdown&dry_run=true" -H "x-cron-secret: $CRON_SECRET"
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=grants_weekly_digest&dry_run=true" -H "x-cron-secret: $CRON_SECRET"
```

Slack app settings (manual): App Home -> turn on the **Home Tab**. Event Subscriptions -> Subscribe to bot events -> add `app_home_opened`, then save and reinstall if Slack asks.

## Metrics, site sections and approvals (Stage 1): `021` + `functions/usm-metrics`

- **`orgs`, `org_sources`.** Every new table has `org_id` (defaults to USM). The Sheets and the Notion grants data source are rows in `org_sources`, not constants: the Slack bot's "known sheets" list and the sheet validator both read it. Each sheet row's `config` holds header aliases, required columns and numeric columns, so a director can change them without a deploy.
- **Metrics.** `metrics/manifest.json` lists every number (key, label, unit, source, audience, `public_safe`, freshness). SQL metrics have a view in `metrics/sql/<key>.sql`, copied verbatim into `021` (a Deno test checks this).
  - `refresh_sql_metric_snapshots()` runs hourly (pg_cron `usm_metrics_refresh_sql`) and upserts `metric_snapshots`.
  - Sheet metrics come from `usm-metrics` daily (pg_cron `usm_metrics_sheets`, 12:20 UTC): `students_reached` (Attendance per term, school year and calendar year), `events_this_term`, `active_chapters` (distinct schools in the newest SSA NETWORK YoY tab with responses).
  - `public_metrics` is the only public view: approved and `public_safe` only, values under 5 suppressed.
  - A failed or missing number is `null` ("unavailable"), never 0. The Monday pulse shows them under **Key numbers**, marked stale past `freshness_hours`.
- **Sheet validator** (`usm-metrics`, `--no-verify-jwt`, header `x-cron-secret`, `?dry_run=true`). Reads this year's and last year's USM Events tabs and the newest SSA NETWORK YoY tab. Skips term headings, TOTAL and running-sum rows. Flags a missing required column or a non-numeric cell in a numeric column. Writes one `sync_runs` row per sheet and posts one plain message per run to `SLACK_LEADERSHIP_PULSE_CHANNEL_ID` (falls back to `SLACK_RHYTHMS_CHANNEL_ID`) as `sheet › tab › row › column: problem`. It never includes a cell value, and an unchanged set of problems is not re-posted.
- **`site_sections`.** Editable website blocks, seeded from the code: `/about` timeline (incl. 13Hacks), four S's and mission; homepage stats, highlights and pillars. Anyone can read; only the approvals queue writes. The site falls back to `src/lib/site-section-defaults.json` if a row is missing or malformed. (`page_sections` from `011` is a separate, older table and is unchanged.)
- **`approvals`: one queue** at `/portal/review` for `site_edit`, `content_change` and `staged_update`.
  - `content_changes` and `staged_website_updates` keep working as before (portal routes, `apply_content_change`/`revert_content_change`, the Slack Approve button and `claimOnce` are unchanged). Triggers mirror each row into `approvals`.
  - `request_site_edit` (staff) proposes; `decide_approval` (directors) applies, and the portal revalidates the page at once; `revert_approval` restores the exact previous content.
  - **Sikhi review gate.** Content mentioning Gurbani/Gurmat terms or written in Gurmukhi, a Slack update flagged for Sikhi review, or an edit the requester ticks, gets `reviewer_role = 'sikhi'`. It cannot be applied (portal) or published (staged) until someone listed in `approval_reviewers` signs off. Directors add reviewers:
    `insert into public.approval_reviewers (profile_id) values ('<profile uuid>');`
- **Tests.** `scripts/db-test.sh` starts a throwaway local Postgres, applies every migration (and re-applies the newest), and runs `supabase/tests/*_test.sql` (RLS, approvals, metrics). Deno tests cover the sheet parser and validator, the pulse metrics, and the manifest/seed consistency.

Setup: apply `021`; deploy `usm-metrics` and `second-brain-rhythms` with `--no-verify-jwt`; set `SLACK_LEADERSHIP_PULSE_CHANNEL_ID` (optional); share both Sheets with the service account (already done for the bot); add Sikhi reviewers. Vault secrets `project_url` and `cron_secret` are the ones `019` already uses.

```bash
curl -s -X POST "https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/usm-metrics?job=sheets&dry_run=true" -H "x-cron-secret: $CRON_SECRET"
```

## Dashboards and one login (Phase 1): `022`

- **Dashboards are specs.** `src/lib/dashboard-spec.ts` defines and validates them; every
  widget names a `metric_key`, never SQL. `src/components/dashboard/DashboardRenderer.tsx`
  draws any spec from `metric_snapshots` with a trust badge (Verified, Fresh, Stale, Error,
  No data), an "as of" time, a "Data" drawer (rows and source) and a CSV link
  (`/api/portal/metrics/<key>/csv`, RLS-scoped). Built-in specs: `src/lib/dashboards/`.
  `public.dashboards` holds custom and agent-built ones (same shape).
- **New metrics:** `chapter_health` (one row per chapter in `dims.ssa_id`, plus the network
  average; rules in `docs/SSA_HEALTH.md`) and `donations_by_month` (directors only).
- **Chapter scope:** chapter leaders read their own chapter's rows of `ssa`-audience metrics
  (`metric_snapshots_chapter_read`), nothing else.
- **Verified badge:** a director inserts into `metric_verifications (metric_key, period, value)`.
- **Pages:** `/portal/command` (ops spec), `/portal/chapters` (health by chapter),
  `/portal/chapter` (own score and what goes into it). `/impact` swaps in live
  `public_metrics` values (active chapters, students reached) when they exist and keeps the
  written figures otherwise.
- **One login.** The PIN login and the `/admin` username/password are gone. Every area uses
  the magic-link session and `profiles.role`:
  - `/admin/*` → `/portal/admin/*` (directors);
  - `/portal/dashboard/*` → `/portal/chapter/*` (Email, Wrapped and Members moved there);
  - `/dashboard/*` and `/ssa/*` → their `/portal` pages.
  The `/api/admin/*` and `/api/portal/*` chapter routes now check the session (director, or
  the leader's own `profiles.ssa_id`) instead of the old cookies.

**Go live:**
1. Apply `022_dashboards.sql` (it refreshes SQL snapshots once at the end).
2. Make sure every chapter leader has `profiles.role = 'ssa_leader'` and `profiles.ssa_id` set
   before announcing the change: the PIN no longer signs anyone in.
3. Optional clean-up once nobody needs them: drop `admin_config`, and the `ADMIN_USERNAME`
   and `ADMIN_PASSWORD` env vars on Vercel. `ssas.pin` is now unused.

Tests: `scripts/db-test.sh` (adds `022_dashboards_test.sql`), `scripts/web-test.sh`
(spec, periods, trust and CSV).

## Work tracking and playbooks (Phase 2a): `023`

- **Projects and tasks** gain `priority`, `sort`, `org_id`; projects gain `ssa_id`, `playbook_id`,
  `anchor_date`; tasks gain `owner_role`. Staff read all work (sevadaars still only change
  what they own); chapter leaders read and change their own chapter's work.
- **Playbooks** (`playbooks`, `playbook_steps`): a step is a title, an offset in days from the
  anchor date and an owner role. `start_playbook(playbook, anchor, chapter, title)` creates a
  project with dated tasks, each assigned to whoever holds the role (`role_assignments`),
  else to the person who started it. Leaders can start published chapter playbooks for
  their own chapter only.
- **Handover**: `handover(from, to, chapter?, note?)` moves open tasks, projects, grants, help
  requests and active roles in one step; done work keeps its owner. Logged in `activity`.
- **Pages**: `/portal/me` (My week: overdue, this week, next two weeks, approvals waiting on
  you, grant deadlines, help requests), `/portal/projects` (board, list, calendar),
  `/portal/projects/<id>` (tasks and activity), `/portal/playbooks`, `/portal/admin/handover`,
  `/portal/chapter/plans` (chapter leaders). `/portal/my-work` redirects to `/portal/me`.

**Go live:** apply `023_work.sql`. Three playbooks are seeded as **drafts** (Plan an event,
Apply for a grant, Onboard a chapter leader) with suggested offsets marked
[Director to confirm]. A director reviews the steps, then publishes them in `/portal/playbooks`.
Add `role_assignments` rows (for example `grant_lead`) so steps are assigned automatically.

## People, organizations and pipelines (Phase 2b): `024`

- **Records:** `people` and `organizations` carry an owner, tags, a pipeline stage, last contact and next step. `sensitivity` is `staff` (all staff) or `director` (directors and the owner).
- **Private contact fields:** `person_private` holds email, phone, address and guardian details. RLS lets only directors and the record's owner read or write it. Notes are not the place for contact details.
- **Links and timeline:** `relationships` types links (`funder_of`, `member_of`, `contact_for`, `works_at`, `mentor_of`, `partner_of`, `about`) between people, organizations, grants, events, projects and chapters. Timeline entries go in `activity` (023). Activity about director-only records is visible to directors only.
- **Where things live:** `source_registry` maps each kind of information to the system that holds it. It is seeded from portal pages and `org_sources`. Owners are left blank for a director to fill in.
- **Backfill:** `crm_backfill()` is idempotent and runs once in the migration; run it again after importing donors or grants.
  - Grant funders become organizations (staff-visible), linked through `grants.organization_id` and `funder_of`.
  - Foundation and corporate donors link to, or become, director-only organizations.
  - Individual donors become director-only people, with email and phone copied to `person_private`.
  - `donors` and `gifts` are unchanged.
- **Duplicates and merges:**
  - `find_duplicates(type)` matches on normalised name, and on website for organizations. For directors it also matches on email.
  - `request_record_merge()` queues a `record_merge` approval.
  - On approve, the approval's apply step moves links, timeline and grants, fills blank fields and combines tags. Revert restores both records exactly.
- **New approval kinds:** the approvals `kind` check now also allows `record_change`, `dashboard`, `metric`, `grant_stage`, `email_draft` and `skill_change`. Later migrations add their apply and revert branches to `approval_apply()` and `approval_revert()`.
- **Pages:** `/portal/people`, `/portal/orgs`, record pages with "What we know", a timeline, links and private contact details, and `/portal/pipelines` (relationships, grants and, for directors, donors; `?tag=` narrows to one pipeline such as sponsorships).

## Actions, alerts, builder and share links (Phase 2c): `025`

- **Approvals:**
  - `request_approval(kind, payload, sikhi)` lets staff propose a `record_change`, `grant_stage`, `metric`, `dashboard` or `email_draft`. The request is validated in the database, and only listed columns may change (`patchable_columns`).
  - Each kind applies and reverts in SQL through `approval_apply()` and `approval_revert()`.
  - Grant stage moves go through `move_grant_stage`, so the stage history is still written.
  - An approved email draft is only cleared to send; a person still sends it.
  - In the portal, sevadaars who change a grant's stage create a proposal.
- **Gap metrics:** `gap_chapters_no_contact`, `gap_events_no_attendance` and `gap_grants_no_owner`, one row per item. They appear on `/portal/command` as gap lists with row links, plus "Assign to me" for directors.
- **Alert rules:**
  - `alert_rules` is checked hourly at :12 by `usm-metrics ?job=alerts`. A rule posts once when it starts firing, and missing numbers never fire.
  - The four seeded rules are inactive. Turn them on at `/portal/admin/alerts`.
- **Dashboards:**
  - Build and preview at `/portal/dashboards/new`, then open at `/portal/d/[slug]`.
  - Directors publish staff and director dashboards directly. Chapter, funder and public dashboards need a `dashboard` approval, with a Sikhi flag when it applies.
  - Any edit puts a dashboard back to draft.
- **Share links:**
  - `share_links` stores only the token's SHA-256, with a maximum life of 180 days, revocation, and a view log.
  - `/share/[token]` uses the service role through `open_share_link()` and shows only public_safe metrics or the metrics listed on the link. It has no CSV, lineage, row links or actions.
- **Onboarding:** `/portal/start` gives a first-week checklist per role and lists `source_registry`.

## Drafts, marketing dashboard and Ask USM: `032` + `usm-marketing/posts`

- **`/portal/drafts`** is the director's landing page. It reads and writes the Notion Content Calendar through `POST /functions/v1/usm-marketing/posts` (`functions/usm-marketing/posts.ts`), because `NOTION_API_KEY` exists only as a function secret.
  - The portal sends the person's own access token. The function checks it with the auth API, then their profile. The function must stay deployed with `--no-verify-jwt` (cron and Slack use it too).
  - Directors can do everything except approve a post marked **Needs Sikhi review**. People in `approval_reviewers` can approve or send back those posts, and see only those unless they are also directors.
  - Allowed moves: Idea/Draft to Approved to Scheduled to Posted, back to Draft with a note, or Dropped. A Sikhi-gated post whose copy is edited after approval goes back to Draft.
  - Every change is written to `content_post_changes` before Notion is touched; if that fails, nothing changes. An open row also locks the post, so changes to one post run one at a time. The table holds the copy, so only directors and (for gated posts) Sikhi reviewers can read it.
  - `finish_content_post_change()` closes the row and adds a one-line `activity` entry without copy. Approve and request changes also add a decided `approvals` row (`kind = 'content_post'`), shown in the `/portal/review` history.
  - A gated post is scheduled or posted only with the exact copy a reviewer approved in the portal. Copy that matches `needs_sikhi_review()` is flagged even if nobody ticked the box.
- **`/portal/dashboards/marketing`** draws `MARKETING_SECTIONS` (`src/lib/dashboards`) from `metric_snapshots`. Posts shipped and top posts are read live from Notion.
- **`ad_grants_metrics`** is typed in by hand. To add a month, or to replace the December 1 to 18 row once the month closes:

```sql
insert into public.ad_grants_metrics (kind, period_start, period_end, clicks, impressions, source, as_of)
values ('month', '2026-12-01', '2026-12-31', <clicks>, <impressions>, '<where the numbers came from>', '<date read>')
on conflict (org_id, kind, period_start) do update set period_end = excluded.period_end, clicks = excluded.clicks,
  impressions = excluded.impressions, source = excluded.source, as_of = excluded.as_of;
```

- **Ask USM panel** (`src/components/portal/AskUsm.tsx`) is on every staff page and sends what the page shows inside the question, after the line `(Asked from the portal page ...)`. The `usm-agent` request has the same fields as before.
- **Director metrics are for directors.** Metrics with `audience = 'director'` are hidden from other staff in the tables and in the agent's `list_metrics` and `get_metric`. Before 032 every staff member could read them.
- **Website updates staged in Slack** appear in `/portal/review`. Approving one queues it; **Mark as live** closes it after someone changes the site, and records who did.

**Go live:** apply `032_ad_grants_metrics.sql`, then deploy `usm-marketing`. Name a Sikhi reviewer (see `approval_reviewers` above) so gated posts can be approved.
