# United Sikh Movement · product context

**What it is:**
- United Sikh Movement (USM) is a 501(c)(3), student-founded in 2014 and incorporated in 2019.
- It supports campus Sikh Student Associations (SSAs) across the US with leadership training, flagship events (13Hacks, the Inter-SSA Conference, Leadership Retreats, Camp Kudrat), ready-to-use resources and fiscal sponsorship.

**Mission (Branding Guide):** Empower Sikhs to lead, strengthen SSA networks, and create a thriving community.

## Who the site serves, in priority order

1. **SSA leaders.** They want the SSA Hub: toolkits, event kits, fiscal sponsorship and retreats. USM is a resource, not an authority: everything is self-serve and nothing requires reporting.
2. **Students.** They want to find the SSA on their campus or start one, find events, and join the email list.
3. **Donors and partners.** They want to give their dasvandh through the Dasvandh Network and see proof that it works.
4. **Alumni.** They can opt in to mentor or speak. Nothing is required.

## Homepage conversion priorities

1. SSA Hub
2. Email list (Mailchimp, through `/api/newsletter`)
3. RSVP for the next flagship event

Donate is always visible in the top navigation.

## Surfaces and modes

| Surface | Mode | Notes |
|---|---|---|
| Homepage, Donate, Get Involved, Start an SSA | Persuade | |
| Chapters / map, Events, Programs, SSA Hub | Operate / Read | |
| Blog and guides | Read | Sikhi content needs director review |
| `<handle>.unitedsikhmovement.org` chapter pages | Operate | Styling only; layout stays |
| `/portal` dashboards | Operate | Token refresh only |

## Hard rules

- Use Notion records only when they are `Currency = Current` and verified; the newest wins conflicts. Outdated programs never appear; Sacramento Langar Seva stays hidden.
- Never invent numbers, dates or quotes. Each stat carries its source, sample size and date.
- Zero personal phones, addresses, donor amounts, passwords or student PII.
- Chapter leaders appear only when `leaders_confirmed` is true. The alumni network is opt-in.
- Keep these working:
  - Google Ads (`AW-17462887254`, signup label) and GA4 (property `513589115`)
  - The Supabase forms: `newsletter_subscribers`, `ssa_applications`, `support_requests`, `registrations`
  - Stripe registration, Dasvandh donations
  - Subdomain routing
