# Supabase

## Apply order

Run in the Supabase SQL Editor, or with `supabase db push`.

1. **Migrations**, in this order. `007` has to run before `002`, because `002` grants column access on columns that `007` adds.
   `001` -> `007` -> `002` -> `003` -> `004` -> `005` -> `006` -> `008` -> `009` -> `010` -> `011` -> `012` -> `013` -> `014` -> `015` -> `016` -> `017`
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
| `llm.ts` / `prompt.ts` | Claude calls (structured JSON), USM rules, the 4 director workflows |
| `cards.ts` | Block Kit cards, buttons, Sources + Trust footer, help menu |
| `files.ts` / `pii.ts` | #braindump .txt/.md/.pdf ingestion and PII redaction |
| `brain.ts` | Shared with `second-brain-ingest` / `second-brain-search`. Keep the three copies identical |

Deploy: `supabase functions deploy second-brain-slack --no-verify-jwt` (Slack calls it without a Supabase JWT).
Tests: `DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none -A supabase/functions/tests/`

Secrets used: `ANTHROPIC_API_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_BRAINDUMP_CHANNEL_ID`, `DIRECTOR_DASHBOARD_URL`. Optional:
- `SECOND_BRAIN_DRAFT_MODEL` (default `claude-opus-5-5`), `SECOND_BRAIN_DRAFT_EFFORT` (default `medium`), `SECOND_BRAIN_FAST_MODEL` (default `claude-haiku-5-5`). If a model errors, calls fall back to `claude-haiku-4-5`.
- `SLACK_DIRECTOR_USER_IDS`: comma-separated Slack user IDs allowed to press Save / Approve / Flag. Unset means anyone in the workspace.

Slack app needs: bot events `app_mention`, `message.channels` (plus `message.groups` / `message.im` for private channels and DMs), Interactivity on the same URL, and scopes `chat:write`, `reactions:write`, `files:read`, `channels:history` (plus `groups:history` / `im:history`).
