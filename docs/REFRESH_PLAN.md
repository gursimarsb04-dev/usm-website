# USM frontend refresh · build plan (Phase 3)

The design spec is in [`../DESIGN.md`](../DESIGN.md), and the product rules are in [`../PRODUCT.md`](../PRODUCT.md).

- **Branch:** `claude/ecstatic-einstein-72ktwu`. **Draft PR:** gursimarsb04-dev/usm-website#17.
- **How the work proceeds:**
  - One step at a time. Each step ends with a summary and a "how to verify" list, then **stops for approval**.
  - Every step must pass `npm run build` and `npm run lint`.
  - Each step gets a Playwright check of the pages it touches at 390 and 1280 wide.
  - Each step gets an `/impeccable critique` → `/impeccable polish` pass on its new sections. This uses the frontend-stack plugins in `.claude/settings.json`; they load in the next session.

## Zero-regression checklist (run at every step)

- [ ] GA4 (`G-YNXL23V85V`, property 513589115) and Google Ads (`AW-17462887254`) both load. `trackSignup` still sends `send_to: AW-17462887254/d_DmCLfhhdAdENaG-oZB`.
- [ ] `/api/newsletter` writes to `newsletter_subscribers`, then to Mailchimp.
- [ ] `/api/apply` writes to `ssa_applications`. `/api/portal/support-requests` reads and writes `support_requests`. `/api/register` writes to `registrations` and runs Stripe checkout; the webhook still marks rows paid.
- [ ] Dasvandh donation links and the `donate_click` event still work.
- [ ] `<handle>.unitedsikhmovement.org/` still rewrites to `/ssas/<handle>`.
- [ ] No Outdated program or chapter shows, and Sacramento Langar Seva stays hidden.
- [ ] No PII: no personal phones, addresses, donor amounts, unconfirmed leaders, or the `pin` column.

---

## Step 1 · Tokens, fonts and shared chrome

**Changes**
- `tailwind.config.ts`:
  - Add the tokens `navy`, `navy-deep`, `brand`, `accent`, `ink`, `muted`, `cream`, `stone`, `rule` and `rule-warm`.
  - Point the legacy `teal`, `gold`, `sand` and `mist` names at them (alias map in DESIGN.md §8).
  - Set the container to 1200px.
- `src/app/globals.css`: CSS variables, `::selection`, `caret-color`, the focus ring and reduced-motion rules. Remove the Phulkari and parallax styles from the refreshed surfaces.
- `src/app/layout.tsx`:
  - Montserrat, Lato and Cormorant Garamond through `next/font/google` (replacing Bricolage Grotesque and Albert Sans).
  - Meta description changes "43 SSAs" to "40+ SSAs".
- `Nav.tsx`: rebuilt to the DESIGN.md header spec. Donate stays visible on phone, with an accessible menu button.
- `Footer.tsx`: rebuilt to the DESIGN.md footer spec. "Join the Network" points to the native form from Step 4b.
- `Button.tsx` and shared SVG icons (arrow, search, menu, external).
- **Text-color audit:** about 100 places use yellow text (`text-gold`). On light backgrounds that fails contrast, so those become `brand` or `navy`.

**Verify**
- Every page still renders in the new palette.
- Chapter subdomains keep their school colors, and `/portal` is readable.
- No Lighthouse contrast failures on `/`, `/about` or `/portal`.

## Step 2 · Verified data refresh and media manifest

**Changes**
- **Supabase migration `015_refresh_is_current.sql`:**
  - Set `is_current=false` on the 58 `ssas` rows that are not among the 24 Current chapters in the Notion Chapters database. The migration deletes nothing.
  - Resolve the CSU Fresno duplicate (`fresno-gurbani` / `fresno-state`). Fresno is not Current, so both rows become `is_current=false`.
  - Set `site_settings.chapter_count_label` to "40+ SSAs".
  - I'll show you the migration before applying it.
- **Chapter count:** replace every "40" and "43" with "40+":
  - `/about`, `/impact`, `/start-an-ssa` and `/ssas`
  - the `/ssas/*/wrapped` pages and `MinisiteNetwork`
  - `blog-articles` (non-Sikhi lines only), `api/newsletter` (email copy), and `portal/settings` and `portal/chapters`
  - `supabase/seed.sql`
- **Chapter band and map:**
  - `ChapterMarquee` reads `is_current` chapters from Supabase. Today it lists unconfirmed campuses and says "+30 more".
  - `SSAMap` pins are filtered to `is_current`.
- **Event catalog:** add `13hacks-2027` to `src/lib/events-catalog.ts`.
  - Jan 22–24, 2027, Krutch Theater, Clark Kerr Campus, UC Berkeley.
  - Price and tiers are still to be confirmed (see open questions).
- **Remove unsourced claims:**
  - the 95% confidence stat
  - "$13,000+" and the $25 / $100 / $1,000 donation tiers
  - "every dollar goes into programming"
  - the four unsourced homepage receipts
  - Also fix the 13Hacks numbers to 91 attendees / 26 mentors.
- **`data/media-manifest.json`:**
  - Built from the proposed draft: event tag, Flickr ID and secret, alt text, `vetted`.
  - Only `vetted: true` photos render.
  - Photo 55413366217 needs its secret re-pulled from Flickr.

**Verify**
- The map and the band show exactly the 24 Current chapters.
- Searching the code for "43 SSA" and for a bare "40 SSAs" finds nothing (seed data excepted, with a note).
- Every stat on the site appears in DESIGN.md's source list.

## Step 3 · Homepage (J v2)

**Changes**
- Rebuild `src/app/(site)/page.tsx` to J v2, top to bottom:
  1. hero (campus search, photo prints, live badge)
  2. chapter band
  3. stats row
  4. **Pick your path** tabs (the "I run an SSA" tab is the SSA Hub preview)
  5. three pillars
  6. 13Hacks block (live countdown)
  7. What students said
  8. email band
  9. footer
- **Live data:**
  - The next flagship comes from Supabase `events`.
  - The countdown uses the event date. Past events switch to a recap, or to the next verified flagship.
- **Campus search:** autocomplete over the `is_current` chapters, using the public columns only. If there's no match, it offers "Start one".
- **Components:**
  - Install Magic UI `marquee` and `number-ticker` through the Magic UI MCP or the shadcn CLI. `number-ticker` adds the `motion` dependency.
  - Restyle `NewsletterSignup` and add the honeypot field.

**Verify**
- Playwright at 390 and 1280: tabs, search and the email signup work. The signup fires GA4 and Ads conversions (checked in Chrome DevTools MCP network).
- `prefers-reduced-motion` stops the band.
- An Impeccable critique scores no P0 or P1 issues.

## Step 4 · Core pages

| Page | Work |
|---|---|
| **Chapters / Map** (`/ssas`) | New tokens, `is_current` pins, region filters, campus search. Leaders show only when `leaders_confirmed`. |
| **Events** (`/events`, `/west-coast-conference`, `/retreat`) | New cards. `/west-coast-conference` and `/retreat` become recap pages with an email CTA (both events are past). |
| **Programs** (`/programs/*`) | New layout. Programs marked Outdated stay hidden. The Camp Kudrat 2025 stat may appear because it is approved. |
| **About** | Story timeline using only verified dates: 2014 founded, 2019 incorporated, Jan 2026 13Hacks. "40+" count. |
| **Donate** | Dasvandh Network CTA, EIN, the fiscal-sponsorship explainer and the `donate_click` event. No invented amounts. |
| **Get Involved / Start an SSA** | Native forms (4b). Pick-your-path entry points. |

### 4b · Form replacement (Typeform and Google Forms → native)

Every replacement gets a Supabase table or route, honeypot plus rate limiting, `track()` with the Ads conversion where it's a signup, and a list view in `/portal`.

| Current external form | Where it is used | Replace with |
|---|---|---|
| Typeform `mL7bujpH` | `/west-coast-conference` | Recap page; registration for future conferences uses the native `RegistrationForm` → `/api/register` |
| Typeform `T2071EHL` | `/retreat` | Same as above |
| Google Form `JOIN_SSA_FORM_URL` | `SSAMap` "Start an SSA" | Existing native `ApplyForm` → `/api/apply` (`ssa_applications`) |
| `forms.gle/wHkPjPA8JVDuFSXE8` (SSA Collective) | Footer, homepage, `/contact`, `/ssas` | New `/join-network` form → new `network_signups` table (migration reviewed first); `ClickTracker` event becomes a `join_network` submit event |
| LSAT Prep `forms.gle/NSWRwTXwppjZMbRi6` | `program-fallbacks.ts`, one blog post (non-Sikhi) | Native program-interest form → `program_interest` table, keyed by program slug |
| Salok Mahala 9 Series sign-up form | `program-fallbacks.ts` | Same program-interest form. Only the link changes; the Sikhi copy is untouched |
| UCSC rides form | `ssa-instagram.ts` (the chapter's own Instagram bio) | **Leave as is.** It belongs to the chapter, not USM |

`TypeformEmbed.tsx` is deleted once nothing uses it.

**Verify:** submit each form in Playwright and confirm:
- the row appears in Supabase and in the portal
- the GA4 event (and the Ads conversion, for signups) fires
- the honeypot blocks a bot-filled submit

## Step 5 · Chapter subdomains and dashboards (styling only)

- `src/app/(chapter)/layout.tsx`, `ChapterMinisite`, `MinisiteBoard` and `MinisiteNetwork`: they pick up the tokens and fonts. Layout and structure stay the same, and the `--sc-*` school colors stay.
- `/portal` (`PortalShell`, panels and tables): token refresh, the new focus states, and readable tables (tabular numbers). Add list views for `network_signups` and `program_interest`.
- The legacy `/dashboard/*` and `/admin/*` redirects stay as they are.
- **Known gap, left alone:** subpaths on a subdomain render main-site pages. Fixing that is routing work, and this brief covers styling only.

**Verify:** visit 3 chapter subdomains (one with school colors, one without, one with an unconfirmed board) and the `/portal` director, sevadaar and leader views at both widths.

## Step 6 · QA and launch

- Playwright run at 390 and 1280 across every refreshed route; fix visual diffs.
- Chrome DevTools MCP: no console errors; tags are present (GA4, Ads); the signup conversion fires; Lighthouse results for performance, accessibility and best practices.
- Automated scans:
  - Outdated content: Langar Seva, Outdated programs and chapters.
  - PII: phone and address patterns, the `pin` column, donor amounts.
  - Count drift ("43", bare "40").
- Run the zero-regression checklist above, then mark the PR ready for review.

---

## Sikhi content: flagged, not edited without director review

- Blog posts touched in PR #14. Until you confirm which 3 you meant, all four stay untouched:
  - `salok-mahala-9-meaning`
  - `how-to-greet-a-sikh-friend`
  - `what-sikh-students-wish-classmates-knew`
  - `turban-job-interview`
- `/guides/sikhi-101`
- The 17 explainer posts in `src/lib/blog-drafts.ts`
- Program copy for the Salok Mahala 9 Series and Camp Kudrat

These pages only pick up the new fonts and colors globally. Their text, headings and structure don't change.

## Open questions

1. Approve `#1B2430` as the body-text color, in place of the guide's light "Charcoal Gray" `#C8C7C3`, which stays for borders.
2. Which 3 PR #14 Sikhi posts did you mean?
3. Is `G-YNXL23V85V` the measurement ID for GA4 property 513589115?
4. 13Hacks 2027: price and tiers for the catalog entry. 2026 cost $15.
5. Photos: confirm the date of the "Leadership Retreat 25" album, and whether USC 2026 conference photos exist yet.
6. Is it OK to create two new Supabase tables (`network_signups`, `program_interest`)? I'll show each migration before applying it.
