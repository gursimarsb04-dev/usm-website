# USM Platform Architecture

United Sikh Movement public site + role-based dashboards.

**Stack:** Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS · Supabase (Auth + Postgres + RLS) · Vercel. Sanity remains for some editorial/blog content until fully migrated into the Supabase content layer.

> Note: This is **not** a Vite app. The live site is Next.js on Vercel (`usm-website-three.vercel.app`).

## Route map

| Area | Path | Who |
|------|------|-----|
| Public site | `/`, `/about`, `/programs`, `/events`, `/ssas`, … | Everyone |
| Chapter landing (new) | `/ssa/[slug]` | Public; leaders get an update panel when signed in |
| Chapter directory | `/ssas`, `/ssas/[slug]` | Public (legacy richer chapter pages — kept working) |
| Magic-link login | `/login` | Anyone with an invited account |
| Director / Sevadaar dashboard | `/dashboard/*` | `director`, `sevadaar` (filtered), `usm_admin` |
| SSA leader dashboard | `/ssa`, `/ssa/help`, `/ssa/events`, … | `ssa_leader` (RLS-scoped to their chapter) |
| Legacy SSA portal | `/portal/*` | Existing PIN/username flow — kept for transition |
| Legacy admin | `/admin/*` | Existing admin session — kept for transition |

## Roles

Stored on `public.profiles.role`:

| Role | Access |
|------|--------|
| `director` (and legacy `usm_admin`) | Full dashboard, all chapters, donors, email list, approve AI edits |
| `sevadaar` | Same `/dashboard` UI, filtered to grants/tasks they own |
| `ssa_leader` | `/ssa` dashboard + edit own chapter content/events; help requests |
| `viewer` | Authenticated read of non-PII operational data where policies allow |

`profiles.ssa_id` links an SSA leader to exactly one chapter.

## Content vs structure

- **Editable in Supabase (content):** events, page sections, announcements, FAQs, programs copy, team roster (names/titles only), chapter landing fields, grants metadata, projects/tasks.
- **Stays in code (structure):** routes, layouts, nav items, components, RLS policies, health-score formula implementation.

See [CONTENT_EDITING.md](./CONTENT_EDITING.md) for AI/human edit rules.

## Core tables (migration `011_roles_content_dashboard.sql`)

### Content
- `page_sections`, `announcements`, `faqs`, `programs_content`, `team_members`, `chapter_page_content`
- Each content table (plus `ssas` / `events`) has `year` and `is_current` (migration `012`). Public site and content RLS use `is_current = true`. Seed from Notion `*_current.json` (plus Outdated rows kept non-current).
- Migration `013` adds portal helpers: `apply_content_change` / `revert_content_change` / `move_grant_stage`, inbox views, `resources`, `site_settings`, `leaders_confirmed`, and approved-only public event reads. Unified app shell is `/portal` (see `docs/PHASE2.md` for deferred work).
- `content_changes` — audit log (`who`, `table_name`, `row_id`, before/after JSON, `source` human|ai, `approved`)

### Operations
- `projects`, `tasks`, `grants` (kanban stages including Draft Zero checklist JSON)
- `help_requests` — SSA → directors
- `ai_helpers`, `ai_messages`
- `google_ads_metrics` — schema ready; import later
- `donors`, `gifts` — **directors only; never send to AI**
- Email list uses existing `newsletter_subscribers` (+ segment stubs)

### Existing (migrations 001–010)
- `ssas`, `profiles`, `events`, `ssa_photos`, `wrapped_submissions`, `support_requests`, `ssa_applications`, registrations, etc.

## Row Level Security

Every exposed table has RLS enabled. Pattern:

- Published content: `anon`/`authenticated` SELECT where `published = true`
- Directors: full access via `is_director()` / `is_admin()`
- Sevadaars: SELECT/UPDATE rows they own (`owner_id = auth.uid()`)
- SSA leaders: rows where `ssa_id = my_ssa()`
- Donors, gifts, raw email list: director SELECT only (no anon)

Helpers live in SQL: `is_admin()`, `is_director()`, `is_sevadaar()`, `my_ssa()`, `my_role()`.

## SSA health score

Documented in `docs/SSA_HEALTH.md`. Simple 0–100 from recent events, attendance/member proxy, and help-request responsiveness. Used on `/dashboard/chapters` only — not a public ranking.

## AI hook points (stubs)

No live model calls in this repo. Outside agents should:

1. **Propose content edits:** `POST /api/ai/webhook` → inserts `content_changes` with `source = 'ai'`, `approved = null`.
2. **SSA “Message USM AI”:** rows in `ai_messages`; a future worker fills `response`.
3. **Chapter “Update this page”:** plain-language request → `content_changes` pending; parsing hook documented in `docs/AI_HOOKS.md`.

Directors approve/reject on `/dashboard/ai`.

## Graceful degrade

If `NEXT_PUBLIC_SUPABASE_URL` / anon key are missing or placeholder:

- Public pages use static fallbacks (chapter roster, catalog events) or friendly empty states
- Dashboards explain that Supabase is not configured yet
- Build and lint succeed without secrets

## Env vars

See `.env.example`. Required for dashboards later: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Server-only: `SUPABASE_SERVICE_ROLE_KEY`. Never commit real keys.

## Related sibling

Mailchimp sync lives conceptually in `usm-website-backend`. This app only stubs integration surfaces under `/dashboard/email`.
