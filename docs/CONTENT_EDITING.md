# Content editing guide (humans + AI employees)

This document defines what is safe to change without touching code or layout.

## Principle

**Content lives in Supabase rows. Structure lives in the Next.js app.**

Future AI “employees” should only create/update content rows (and propose changes via `content_changes`). They must not alter schema, delete chapters, or edit layout/code.

## Allowed

- Create or update rows in content tables listed below
- Propose edits via `content_changes` with `source = 'ai'` and `approved = null` (directors approve on `/dashboard/ai`)
- Update chapter landing fields for the AI/leader’s own chapter (after approval when required)
- Add events, announcements, FAQ answers, program blurbs, team name/title entries
- Update grant notes / Draft Zero checklist flags when acting as an assigned sevadaar (ops, not public copy)

## Not allowed

- Schema changes (new tables/columns, dropping constraints, changing RLS)
- Deleting SSA chapters (`ssas` rows) or bulk-deleting historical events
- Editing layout, routes, navigation structure, components, or Tailwind tokens
- Reading or sending **donors**, **gifts**, or **email subscriber PII** to any AI
- Storing phone numbers, personal emails, or home/campus addresses in public content fields
- Approving their own AI-proposed edits (directors only approve)
- Changing another user’s `profiles.role` or `ssa_id` unless explicitly directed by a human director via SQL/admin

## Tables safe for content edits

| Table | Key fields | Notes |
|-------|------------|-------|
| `page_sections` | `slug`, `page_path`, `heading`, `body`, `sort_order`, `published` | Stable `slug` per section |
| `announcements` | `slug`, `title`, `body`, `starts_at`, `ends_at`, `published` | |
| `faqs` | `slug`, `question`, `answer`, `category`, `sort_order`, `published` | |
| `programs_content` | `slug`, `title`, `summary`, `body`, `sort_order`, `published` | Supabase content layer (may coexist with Sanity) |
| `team_members` | `slug`, `name`, `title_role`, `bio`, `sort_order`, `published` | Names/titles only — no contact PII |
| `chapter_page_content` | `ssa_id`, `about`, `join_url`, `socials`, `leaders` | `leaders` = `[{name, role}]` only |
| `events` | `title`, `description`, `starts_at`, `ends_at`, `location`, `registration_url`, `ssa_id`, `type`, `status` | Prefer chapter-scoped creates for leaders |
| `content_changes` | audit fields | Prefer insert proposals; do not forge `approved = true` |

## Ops tables (staff; not “marketing content”)

Directors/sevadaars may update `projects`, `tasks`, `grants`, `help_requests` status fields per RLS. These are operational, not public page copy.

## Never send to AI (PII)

| Table / data | Rule |
|--------------|------|
| `donors` | Directors only in UI; **never** include in AI context |
| `gifts` | Directors only; **never** include in AI context |
| `newsletter_subscribers` / email list | Directors only; **never** include in AI context |
| Phone, personal email, street address | Do not store in content tables or chapter leader JSON |

## Currency (current vs outdated)

Content tables include:

- `year` — optional label (e.g. `2025-26` or `2026`)
- `is_current` — boolean; **public site only shows `is_current = true`**

Seed from the year-tagged Notion export (`chapters_current.json`, `events_current.json`, `programs_and_content_current.json`). Outdated rows may remain with `is_current = false` for history; do not delete chapters solely because they are outdated. Public chapter count uses **43 SSAs** (Aug 2026); Sacramento Langar Seva is Outdated and must not appear as a current program.

### Editing model (Phase 1)

| Kind | Who | Behavior |
|------|-----|----------|
| Chapter-owned fields (`chapter_page_content`) | SSA leader | Publish immediately; logged as `content_changes` with `status=applied`; director can Revert |
| AI proposals / USM-wide pages | AI or staff proposal | Stay `pending` until director Approve → `apply_content_change()` |
| Plain-language “Update this page” chat | SSA leader | Creates a **pending** human change for Review (optional helper) |

Student leader names stay off public pages until `ssas.leaders_confirmed` is true.

## Validation rules

- `slug`: lowercase kebab-case, unique per table, stable once published
- `published`: boolean; unpublished rows must not appear on the public site
- `is_current`: public pages and anon RLS on content tables require true
- Dates: ISO timestamptz; `ends_at` ≥ `starts_at` when both set
- `leaders` / `board_members` JSON: only `name` and `role` (optional `photo_url` if already used elsewhere — still no phone/email)
- `socials` JSON: public handles/URLs only (Instagram, Linktree, etc.)
- Grant `stage`: one of `research`, `selected`, `waiting_approval`, `draft_zero`, `consulting_review`, `submitted`, `awarded`, `declined`, `reporting_due`
- AI edits: always insert `content_changes` first; set `approved` only via director action

## Audit log

Every meaningful AI (and preferably human) content mutation should leave a `content_changes` row:

- `changed_by`, `table_name`, `row_id`, `field_name` (or full row)
- `before_json` / `after_json`
- `source`: `human` | `ai`
- `approved`: `null` (pending), `true`, `false`
- `created_at`

## Explicit rule list (copy for agents)

1. **Allowed** = create/update content rows in the tables above (and propose via `content_changes`).
2. **Not allowed** = schema changes, deleting chapters, editing layout/code, accessing donor/email PII, self-approving AI edits.
3. Prefer small, reversible edits with clear slugs.
4. If unsure whether a field is public-safe, leave it unchanged and flag in `content_changes.notes`.
5. Never invent personal contact details.
