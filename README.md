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
| **Forms (replaces Typeform)** | `/portal/forms`, `/f/<link-name>` | Directors build forms, open/close them, see responses, export CSV. See below |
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
   `001` → `007` → `002` → `003` → `004` → `005` → `006` → `008` → `009` → `010` → `011` → `012` → `013` → `014` → **`018`** (forms; `015`–`017` were applied on the live project outside this repo)
3. Then run `supabase/seed.sql` (year-tagged `*_current` content; Outdated rows with `is_current=false`; no public leader names until confirmed; EXAMPLE grants/tasks only).
4. Settings → API → copy URL + **anon** key into `.env.local`
5. Copy **service_role** key into `.env.local` (server-only; never `NEXT_PUBLIC_`)
6. Authentication → Providers → enable **Email** (magic links + OTP codes)

### 2b. Custom SMTP (required before inviting many leaders)

Supabase’s default email SMTP is **rate-limited** (about 2 messages/hour) and meant for non-production. Before inviting chapter leaders:

1. Create a free [Brevo](https://www.brevo.com/) account (300 sends/day on free).
2. Supabase → Project Settings → Authentication → SMTP Settings → enable custom SMTP with Brevo credentials.
3. Confirm Auth email templates still include the magic link **and** the 6-digit code.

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

## Forms (replaces Typeform)

Native forms that ask one question at a time, like Typeform. Answers are stored in Supabase (`forms`, `form_responses`; migration `018`).

- **Build and edit:** Portal → **Forms** (directors only). You can add, reorder and branch questions ("only show if…"), set a close date and confirmation text, and choose who gets emailed about each new response. A live preview sits next to the editor. No code changes needed.
- **Share:** every open form lives at `/f/<link-name>`. To put one on a page, use `<FormEmbed slug="…" />` (see `/retreat`, `/west-coast-conference`).
- **Event registration and payment:** link a form to an event in `src/lib/events-catalog.ts`. Each response then also creates a `registrations` row, and paid events go to Stripe Checkout. Tiers and discount codes are always priced on the server. Use **Save answer as** on questions (at least Full name and Email).
- **Responses:** Portal → Forms → *N responses*. Search, filter by payment status, expand any response, or **Download CSV**.
- **Respondent experience:** keyboard shortcuts (Enter, A–Z, Y/N), a progress bar, answers saved if the page is refreshed, a review step before submitting, and the server re-checks every answer. A honeypot field and rate limits handle spam.

### Go-live checklist

1. Run migration `018_forms.sql` (already applied to the live `usm-website` project). It also creates the two event forms, rebuilt from the old site forms, as **closed**.
2. Before switching off Typeform, export your Typeform responses to CSV. They aren't imported.
3. In Vercel, set `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `MAILCHIMP_API_KEY`. Portal → Forms shows a setup check listing which ones are missing.
   Without Stripe, paid forms still save the registration and tell the person the team will follow up about payment.
4. Open a form in Portal → Forms, then submit a test response.

## Content model (Phase 1)

- **Chapter-owned fields** (about, join link, socials, leaders): publish immediately from My page, logged in `content_changes`, directors can **Revert** from Review.
- **AI edits and USM-wide pages**: pending until a director **Approve**s (calls `apply_content_change`).
- Public chapter count label: **43 SSAs** (`site_settings`). Directory lists `is_current` chapters with a “more being added” note.
- Student leader names are **not** public until `leaders_confirmed` (leaders add them in the portal).
- Pending public event submissions are **not** readable via anon API (`status = approved` only).

See [`docs/CONTENT_EDITING.md`](docs/CONTENT_EDITING.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/PHASE2.md`](docs/PHASE2.md).

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local Next server |
| `npm run build` | Production build |
| `npm run lint` | Next lint |
| `npx tsx scripts/import-internal.ts` | Import internal grants/tasks |

## Privacy

Seed and public pages omit phones, personal emails, street addresses, and donor data. Event descriptions from Notion were internal planning notes — public UI shows name / date / location only. Public chapter count uses **43 SSAs**. Grants and tasks stay out of the repo.
