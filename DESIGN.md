# USM Design System (Direction J v2)

The visual system for unitedsikhmovement.org, its chapter subdomains
(`<handle>.unitedsikhmovement.org`) and the portal dashboards.

- **Approved:** Direction J v2 (desktop + phone) on the "USM refresh: directions" design canvas.
- **Anchored to:** the USM Branding Guide in Notion.
- **Balance:** about 70% student energy (Hack Club / Girl Up) and 30% community warmth.
- **Read with:** [`PRODUCT.md`](PRODUCT.md) for who the site serves and the content rules, and [`docs/REFRESH_PLAN.md`](docs/REFRESH_PLAN.md) for the build steps.

## 1. Principles

1. **Mature, not loud.**
   - Deep navy is the base; brand blue does the work; yellow is a highlight.
   - Square-ish corners, soft real shadows and plenty of white space.
   - No stickers, no hard offset shadows, no pill buttons.
2. **A resource, not an authority.** Copy offers help ("Take what helps, skip what doesn't"). Never mandate reporting or imply chapters answer to USM.
3. **Proof over promises.**
   - Every number comes from a Current, verified Notion record or an approved Story Bank summary.
   - Show each number with its source, sample size and date.
   - Never invent numbers, dates or quotes.
4. **One loud moment per page.** On the homepage it's the yellow 13Hacks block. Everything else stays calm around it.
5. **Show, then route.** Fewer sections that each do more. Example: the Pick your path tabs double as the SSA Hub preview.

## 2. Color

| Token | Hex | Role |
|---|---|---|
| `navy` | `#0A2A47` | Base: hero, header, email band, primary dark buttons, headings on light |
| `navy-deep` | `#06192C` | Footer, chapter band |
| `brand` | `#0076CF` | Branding Guide blue: links, search button, numbers in proof, focus accents |
| `brand-hover` | `#005A9E` | Hover for `brand` |
| `accent` | `#FFCC24` | Branding Guide yellow: Donate, the flagship block, underline highlight, focus ring, band separators |
| `accent-hover` | `#FFD54F` | Hover for `accent` |
| `ink` | `#1B2430` | Body text (replaces the guide's light "Charcoal Gray" for text; pending approval) |
| `muted` | `#5A6573` | Secondary text on light (≥4.5:1 on white and cream) |
| `muted-on-navy` | `#C9D6E3` | Secondary text on navy |
| `paper` | `#FFFFFF` | Default page |
| `cream` | `#FBF7EE` | Warm bands (stats, testimonial cards) |
| `stone` | `#F6F5F1` | Panels (Pick your path) |
| `rule` | `#E3E2DE` | Hairlines and borders (guide's `#C8C7C3` family) |
| `rule-warm` | `#DCD5C2` | Hairlines on cream and stone |

Rules:
- Yellow is never a body-text color. It's used only as a fill (with navy text), on underlines and rules, or for small text on navy.
- Text on navy is white or `muted-on-navy`, never gray.
- `::selection` is yellow with navy text. `caret-color` is brand.
- Chapter minisites keep their own school colors (`--sc-*` variables). USM tokens style only the shared chrome around them.

## 3. Typography

| Role | Face | Weights | Use |
|---|---|---|---|
| Display / UI | Montserrat | 500, 600, 700, 800 | Headlines (700), section titles (700), UI and buttons (600), the 13Hacks title (800) |
| Body | Lato | 400, 700 | Paragraphs, form text, captions |
| Accent serif | Cormorant Garamond | 600 italic, 500 italic | Proof numbers, pull quotes, photo captions, one emphasized word ("monthly.") |

All three load through `next/font/google`, in place of Bricolage Grotesque and Albert Sans.

Type scale (desktop → phone):

| Element | Desktop | Phone |
|---|---|---|
| Hero h1 | 76 | 46 |
| Section h2 | 40 | 30 |
| Card / panel h3 | 22–24 | 22–24 |
| Lede | 19 | 17 |
| Body | 16 | 16 |
| Small | 14 | 14 |
| Fine print | 13 | 13 |

Type rules:
- Headings use letter-spacing −0.02 to −0.03em and `text-wrap: balance`.
- Body text measure is 65–75 characters.
- Numbers use `font-variant-numeric: tabular-nums` in stats and countdowns.
- No eyebrow or kicker labels above headings; the heading carries itself.
- No section numbering ("01 / 02") unless the order is real information.

## 4. Space, shape, depth

- **Container:** `max-width: 1200px`, 24px side padding. Replaces `maxWidth.wrap: 72rem`.
- **Section rhythm:** 96px between sections on desktop, 64px on phone. More space above a heading than below it.
- **Corners:** 4px for buttons and inputs; 6px for panels and the flagship block. Round shapes only for the countdown badge.
- **Depth:**
  - Soft offset shadows only, e.g. `0 18px 40px rgba(0,0,0,.35)` on photo prints.
  - No zero-blur block shadows and no colored halos.
  - No one-sided accent bars on rounded boxes; use a full border, a tint or a hairline instead.
- **Dividers:** 1px hairlines (`rule`, `rule-warm`), plus a 1px `ink` top rule to anchor lists and tables.

## 5. Components

| Component | Spec |
|---|---|
| **Header** | Navy. White logo chip. Nav: Chapters, SSA Hub, Events, Programs, About. Yellow **Donate** button always visible. On phone the nav collapses into a 44px menu button and Donate stays visible. |
| **Hero** | h1 "Run it like a movement." with a yellow underline highlight. One lede. **One campus search** as the primary action, with small links under it: "Lead an SSA? Open the SSA Hub" and "No SSA yet? Start one". Right side: three photo prints (white frame, slight tilt, Cormorant caption) plus the live countdown badge. On phone: one print. |
| **Countdown badge** | Yellow circle linking to RSVP. Counts the days to the next verified flagship from Supabase `events`. Hidden once the event starts. |
| **Chapter band** | Navy-deep. Fixed label "24 confirmed chapters · See the map" on the left, then a marquee of chapter links to their subdomains. Shows only `is_current` chapters. Pauses on hover and focus, stops for reduced motion. The duplicate copy is `aria-hidden` with `tabindex=-1`. Built on the Magic UI Marquee. |
| **Stats row** | Cream band with 4 stats over a hairline: 40+ SSAs, 120+ leaders trained, 1,778 attendees (Fall 2025 + Spring 2026), 501(c)(3) fiscal sponsor. Optional Magic UI NumberTicker, off under reduced motion. |
| **Pick your path** | Tabs: I run an SSA (default) · I'm a student · I want to give · I'm an alum. The panel (stone background) holds a title, blurb and navy CTA, plus 3–4 links in two columns. The "I run an SSA" panel **is** the SSA Hub preview: Start / Run / Grow / Fund. On phone the tabs scroll sideways. |
| **Three pillars** | Full-width strip, three columns with hairline dividers: Sikhi development, Professional development, SSA collective. Each has a one-line promise, the program names and one proof stat in Cormorant. |
| **Flagship block** | The page's one yellow block. Event title (Montserrat 800), the "Our next flagship" sentence with date, venue and last year's numbers, a live D/H/M countdown in navy tiles and a navy RSVP button. After the event: a recap plus email CTA, or the next verified flagship. |
| **What students said** | Exact Notion quote (Cormorant italic) next to a 3-row stat list. Every row shows its source, response count and date. |
| **Email band** | Navy. "Get the good stuff, *monthly.*" plus an email field and yellow button. Fine print: "One email a month: events, scholarships and SSA wins. Unsubscribe anytime." Includes a honeypot field. Posts to `/api/newsletter`, which writes to Supabase and then to Mailchimp, and fires `trackSignup`. |
| **Footer** | Navy-deep. Logo, one-line mission, socials from `SOCIAL_LINKS`. Columns: Find, Organization, Get involved (Donate, Alumni network (opt-in), Partner with us, Chapter login). Legal line with 501(c)(3), EIN and "Donations processed by Dasvandh Network". |
| **Buttons** | Montserrat 600 15px, 13×20 padding, 4px radius. Variants: `brand`, `navy`, `accent`, `outline-on-navy`. Every button has a hover state, a visible focus state (2px yellow ring, 3px offset) and a disabled/loading state. |
| **Icons** | Drawn SVG with a 1.8 stroke and round caps (arrow, search, menu, external). No unicode glyphs or emoji as icons. |
| **Forms (native)** | Visible labels, 4px inputs, inline errors that name the fix, honeypot plus server-side rate limit, `track()` and Ads conversion on success. Submissions are listed in the portal. |

## 6. Motion

- **One authored moment per page:** on the homepage, the chapter band. Everything else appears without entrance animation.
- **Transitions:** hover/press under 200ms with ease-out `cubic-bezier(.16,1,.3,1)`.
- **Reduced motion:** `prefers-reduced-motion` stops the marquee and number tickers and removes any scroll-reveal.
- Retire `ScrollProgress`, `Parallax` and blanket `FadeUp` on the refreshed pages.

## 7. Imagery

- Only photos listed in [`data/media-manifest.json`](docs/REFRESH_PLAN.md#step-2) with `vetted: true`. Each one has an event tag, a Flickr ID and alt text.
- Photo prints are for real event photos only, never stock.
- No phulkari or other pattern textures in the refreshed design.

## 8. Subdomain and dashboard inheritance

- **Mechanism:** tokens live in `tailwind.config.ts` and `globals.css`. The legacy names `teal`, `gold`, `sand` and `mist` stay as **aliases** pointing at the new tokens, so the ~1,050 existing class uses across the main site, `(chapter)` minisites and `/portal` re-theme in one change.
- **Alias map:**

  | Legacy | → | New token |
  |---|---|---|
  | `teal` | → | `navy` |
  | `teal-ink` | → | `navy-deep` |
  | `teal-soft` | → | `brand` |
  | `gold` | → | `accent` |
  | `gold-deep` | → | `#E6B400` |
  | `sand` | → | `cream` |
  | `mist` | → | `#EAF2FA` (brand tint) |

- **Audit:** about 100 uses of yellow text (`text-gold`) need a pass. Yellow text on light backgrounds fails contrast and becomes `brand` or `navy`.
- **Chapter subdomains:** layout and structure are unchanged; only styling changes. School colors (`--sc-*`) stay per chapter. The middleware rewrite of `/` to `/ssas/<handle>` is untouched.
- **Portal and dashboards:** token remap only. New native-form submissions get list views in `/portal`.

## 9. Content guardrails (enforced in review)

- Notion data: show only records with `Currency = Current` that are verified; the newest record wins conflicts. Never show Outdated programs; Sacramento Langar Seva stays hidden.
- Chapter count is "40+ SSAs" sitewide. The map and band show only the 24 `is_current` chapters.
- No personal phones, addresses, donor amounts, passwords or student PII.
- Chapter leaders appear only when `leaders_confirmed`. The alumni network is opt-in.
- Sikhi educational content is **not** edited without director review. See the flagged list in `docs/REFRESH_PLAN.md`.
