# USM Website — unitedsikhmovement.org

Public site + role-aware portal for United Sikh Movement.

**Stack:** Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS · Supabase (Auth + Postgres + RLS) · Sanity (legacy editorial) · Vercel (`usm-website-three.vercel.app`).

> This is **not** a Vite app. The production app is Next.js on Vercel.

## What you get

| Area | Path | Notes |
|------|------|--------|
| Public site | `/`, `/about`, `/programs`, `/events`, `/ssas`, … | Existing pages kept working |
| Chapter directory | `/ssas` | Headline **43 SSAs**; lists current chapters; more being added |
| Chapter page (canonical) | `/ssas/[slug]` | `/ssa/[slug]` redirects here |
| Magic-link / email-code login | `/login` | Supabase OTP; invite-only |
| **Portal (Phase 1)** | `/portal` | Role-aware: director inbox, sevadaar My work, SSA leader mobile tabs |
| Director | `/portal/inbox`, `/grants`, `/projects`, `/chapters`, `/help`, `/review`, `/resources`, `/settings` | Full CRUD; approve applies patches |
| Sevadaar | `/portal/my-work`, `/grants`, `/resources` | Assigned grants/tasks only |
| SSA leader | `/portal/chapter/*` | Events, My page (publish + log), Help, Resources, Ask USM stub |
| Legacy PIN `/portal/dashboard`, `/admin` | Redirect to `/login` or `/portal` | Frozen |

Without Supabase env vars the public site still renders; `/portal` explains that sign-in is not configured.

## Setup

### 1. Install and run

```bash
npm install
cp .env.example .env.local
npm run dev   # http://localhost:3000
```

### 2. Create a free Supabase project

1. [supabase.com](https://supabase.com) → new project
2. SQL Editor → run migrations in order (see `supabase/README.md`):
   `001` → `007` → `002` → `003` → `004` → `005` → `006` → `008` → `009` → `010` → `011` → `012` → **`013`**
3. Then run `supabase/seed.sql` (year-tagged `*_current` content; Outdated rows with `is_current=false`; no public leader names until confirmed; EXAMPLE grants/tasks only).
4. Settings → API → copy URL + **anon** key into `.env.local`
5. Copy **service_role** key into `.env.local` (server-only; never `NEXT_PUBLIC_`)
6. Authentication → Providers → enable **Email** (magic links + OTP codes)

### 2b. Custom SMTP (required before inviting many leaders)

Supabase’s default email SMTP is **rate-limited** (about 2 messages/hour) and meant for non-production. Before inviting chapter leaders:

1. Create a free [Brevo](https://www.brevo.com/) account (300 sends/day on free).
2. Supabase → Project Settings → Authentication → SMTP Settings → enable custom SMTP with Brevo credentials.
3. Confirm Auth email templates still include the magic link **and** the code (8 digits on this project; the form takes 6 to 8).

### 2c. Free-tier pause

Free Supabase projects **pause after about a week of inactivity**. A weekly digest job (Phase 2) or any scheduled ping keeps the project awake; otherwise resume from the dashboard after pause.

### 3. Invite the first director

1. Auth → Users → Invite user (their email)
2. They open `/login`, complete the magic link or code once (creates `profiles` row)
3. In SQL:

```sql
update public.profiles
set role = 'director'
where id = '<their-auth-user-uuid>';
```

Users **cannot** change their own `role` or `ssa_id` (trigger in migrations `011`/`013`).

### 4. Make someone an SSA leader

```sql
update public.profiles
set role = 'ssa_leader',
    ssa_id = (select id from public.ssas where slug = 'uc-davis'),
    full_name = 'Name'
where id = '<their-auth-user-uuid>';
```

They sign in at `/login` and land on `/portal/chapter`.

### 5. Sevadaar

```sql
update public.profiles set role = 'sevadaar' where id = '<uuid>';
-- Assign grants/tasks by setting owner_id on those rows
```

### 6. Vercel

1. Import the GitHub repo in Vercel
2. Set env vars from `.env.example`
3. Deploy; domain cutover last after owner review

### 7. Internal grants / projects (optional, local only)

Real grants/tasks stay **out of the repo**. Import locally via `scripts/import-internal.ts` and gitignored `data/internal/`.

## Content model (Phase 1)

- **Chapter-owned fields** (about, join link, socials, leaders): publish immediately from My page, logged in `content_changes`, directors can **Revert** from Review.
- **AI edits and USM-wide pages**: pending until a director **Approve**s (calls `apply_content_change`).
- Public chapter count label: **43 SSAs** (`site_settings`). Directory lists `is_current` chapters with a “more being added” note.
- Student leader names are **not** public until `leaders_confirmed` (leaders add them in the portal).
- Pending public event submissions are **not** readable via anon API (`status = approved` only).

See [`docs/CONTENT_EDITING.md`](docs/CONTENT_EDITING.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/PHASE2.md`](docs/PHASE2.md).

## AI coworker (Phase 3, off by default)

The Slack bot can hand questions to a Claude Managed Agent that reads USM's data with the asker's own portal permissions and can only *propose* changes (they wait in Review). It stays off until a director sets the runtime to Managed in **Admin → Agent** and `AGENT_RUNTIME=managed` is set on `second-brain-slack`. Over 80% of the monthly budget it falls back to the current bot; at 100% it stops. Setup, the agent's Skills and the cost spike: [`agent/README.md`](agent/README.md).

With the agent on, staff can also ask it from the portal (**Ask**, including "meeting notes → proposed tasks"), scheduled Slack posts can be written by it (always checked against the template's figures), and each person and organization page gets a short "What we know" summary.

## Other organizations (Phase 5)

Each signed-in person belongs to one organization (`profiles.org_id`, default USM) and sees only that organization's rows; tables from before 021 stay USM-only. A new organization starts from the template pack in [`templates/nonprofit-ops/pack.json`](templates/nonprofit-ops/pack.json) (metrics, a dashboard, playbooks, alert rules, agent skills, all off) and connects its own Sheets at **/portal/setup**.

**Going live:** every migration, secret, deploy and setting, in order: [`docs/GO_LIVE.md`](docs/GO_LIVE.md).

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local Next server |
| `npm run build` | Production build |
| `npm run lint` | Next lint |
| `npx tsx scripts/import-internal.ts` | Import internal grants/tasks |
| `scripts/db-test.sh` | Apply every migration to a local Postgres and run `supabase/tests` |
| `scripts/web-test.sh` | Deno tests for `src/lib` (`tests/web`) |
| `scripts/agent-cost-spike.ts` | Compare cost and accuracy of the legacy bot and the agent ([how](agent/README.md#cost-spike)) |
| `deno run -A scripts/sync-skills.ts` | Write approved skill changes into `agent/skills/` (then `ant apply`) |
| `deno run -A --sloppy-imports scripts/export-pack.ts` | Regenerate the template pack from USM's setup |
| `deno run -A scripts/install-pack.ts --slug … --name …` | Create an organization from the pack (service role) |

## Privacy

Seed and public pages omit phones, personal emails, street addresses, and donor data. Event descriptions from Notion were internal planning notes — public UI shows name / date / location only. Public chapter count uses **43 SSAs**. Grants and tasks stay out of the repo.
