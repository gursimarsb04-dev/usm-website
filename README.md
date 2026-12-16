# USM Website — unitedsikhmovement.org

Public site + role-based dashboards for United Sikh Movement.

**Stack:** Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS · Supabase (Auth + Postgres + RLS) · Sanity (legacy editorial) · Vercel (`usm-website-three.vercel.app`).

> This is **not** a Vite app. The production app is Next.js on Vercel.

## What you get

| Area | Path | Notes |
|------|------|--------|
| Public site | `/`, `/about`, `/programs`, `/events`, `/ssas`, … | Existing pages kept working |
| Chapter landing | `/ssa/[slug]` | Light USM badge; content from DB |
| Chapter directory | `/ssas` | Map + list; links to chapter pages |
| Magic-link login | `/login` | Supabase email OTP |
| Director / Sevadaar dashboard | `/dashboard/*` | Overview, projects, chapters, grants CRM, donors, email, ads, AI queue |
| SSA leader dashboard | `/ssa`, `/ssa/help`, `/ssa/events`, … | Scoped by RLS to their chapter |
| Legacy portal / admin | `/portal`, `/admin` | Kept for transition |

Without Supabase env vars the public site still renders (static fallbacks / empty states) and dashboards explain that sign-in is not configured yet.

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
   `001` → `007` → `002` → `003` → `004` → `005` → `006` → `008` → `009` → `010` → `011` → `012`
3. Then run `supabase/seed.sql` (year-tagged public content from `*_current.json` + Outdated rows with `is_current=false`; EXAMPLE grants/tasks only).
4. Settings → API → copy URL + **anon** key into `.env.local`
5. Copy **service_role** key into `.env.local` (server-only; never `NEXT_PUBLIC_`)
6. Authentication → Providers → enable **Email** (magic links)

### 3. Invite the first director (Gursimar / Simar)

1. Auth → Users → Invite user (their email)
2. They open `/login`, complete the magic link once (creates `profiles` row)
3. In SQL:

```sql
update public.profiles
set role = 'director'
where id = '<their-auth-user-uuid>';
```

### 4. Make someone an SSA leader

```sql
-- Link their auth user to a chapter
update public.profiles
set role = 'ssa_leader',
    ssa_id = (select id from public.ssas where slug = 'rutgers-university-new-brunswick'),
    full_name = 'Name'
where id = '<their-auth-user-uuid>';
```

They sign in at `/login` and land on `/ssa`.

### 5. Sevadaar (staff, filtered dashboard)

```sql
update public.profiles set role = 'sevadaar' where id = '<uuid>';
-- Assign grants/tasks by setting owner_id on those rows
```

### 6. Vercel

1. Import the GitHub repo in Vercel
2. Set env vars from `.env.example` (at least `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
3. Deploy; domain cutover last after owner review

### 7. Internal grants / projects (optional, local only)

`grants.json` and `projects_tasks.json` are **internal** — do not commit them.

```bash
cp /path/to/grants.json /path/to/projects_tasks.json data/internal/
export USM_INTERNAL_DATA_DIR="$(pwd)/data/internal"
export NEXT_PUBLIC_SUPABASE_URL=...
export SUPABASE_SERVICE_ROLE_KEY=...
npx tsx scripts/import-internal.ts --dry-run
npx tsx scripts/import-internal.ts
```

See `data/internal/README.md`.

## Content editing (AI + humans)

Editable marketing/ops copy lives in Supabase tables with stable slugs. Structure (routes, layout, nav) stays in code.

- Rules: [`docs/CONTENT_EDITING.md`](docs/CONTENT_EDITING.md)
- Architecture / RLS / roles: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- AI webhook stubs: [`docs/AI_HOOKS.md`](docs/AI_HOOKS.md)
- SSA health formula: [`docs/SSA_HEALTH.md`](docs/SSA_HEALTH.md)

**Never send to AI:** `donors`, `gifts`, email subscriber PII.

## Design system

- Teal `#235470` structure · Gold `#F5D78C` for CTAs
- Fonts: Bricolage Grotesque (display) / Albert Sans (body)
- Prefer existing `<FadeUp>`, `<Phulkari>`, empty states — owner will polish visuals later

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local Next server |
| `npm run build` | Production build |
| `npm run lint` | Next lint |
| `npx tsx scripts/import-internal.ts` | Import internal grants/tasks |

## Privacy

Seed and public pages intentionally omit phones, personal emails, street addresses, and donor data. Event descriptions from Notion were internal planning notes — public UI shows name / date / location only. Public chapter count uses **43 SSAs** (Aug 2026 winner); Outdated facts stay in seed with `is_current = false`. Grants and tasks stay out of the repo.
