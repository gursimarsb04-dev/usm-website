# Supabase

## Apply order

Run in the Supabase SQL Editor, or with `supabase db push`.

1. **Migrations**, in this order. `007` has to run before `002`, because `002` grants column access on columns that `007` adds.
   `001` -> `007` -> `002` -> `003` -> `004` -> `005` -> `006` -> `008` -> `009` -> `010` -> `011` -> `012` -> `013` -> `014` -> `018` (`015`–`017` exist only on the live project)
   - `011` — roles, content tables, grants CRM, audit log, RLS
   - `012` — `year` + `is_current` on content tables; public RLS requires `is_current`
   - `013` — portal v1: ssa_id guard, approved-only event reads, apply/revert, inbox views, resources, site_settings
   - `018` — native forms (`forms`, `form_responses`), which replace Typeform. Also creates the two event registration forms as closed. Safe to re-run.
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
