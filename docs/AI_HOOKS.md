# AI integration hooks (stubs)

No live model calls ship in this app. Outside agents (Cursor Cloud, n8n, custom workers) should use these contracts.

## 1. Propose a content edit

`POST /api/ai/webhook`

Headers: `Authorization: Bearer <AI_WEBHOOK_SECRET>` (env; returns 503 if unset)

Body (preferred shape — matches `content_changes` columns):

```json
{
  "table_name": "announcements",
  "row_id": "uuid-or-null-for-create",
  "field_name": "body",
  "before": { "body": "old" },
  "after": { "body": "new", "title": "…" },
  "notes": "why this change"
}
```

Legacy aliases also accepted: `target_table`, `target_id`, `field`, `summary`, `proposed_value`.

Allowed `table_name` values: `page_sections`, `announcements`, `faqs`, `programs_content`, `team_members`, `chapter_page_content`, `events`, `ssas`.

Effect: inserts `content_changes` with `source = 'ai'`, `approved = null`. Directors approve on `/dashboard/ai`. Applying the patch to the target table happens only after approval (follow-up job; not done by the webhook).

## 2. Review route

`POST /api/dashboard/content-changes/:id` with `{ "decision": "approve" | "reject" }`.

Directors only. Sets `approved`, `approved_by`, `approved_at`.

## 3. SSA “Message USM AI”

UI: `/ssa/ai` → inserts `ai_messages` (`message`, `ssa_id`, `user_id`, `status = 'pending'`).

Future worker: poll or Edge Function on insert → write `response`, set answered status.

## 4. Chapter “Update this page” chat

On `/ssa/[slug]`, signed-in leaders submit plain language via `POST /api/ssa/page-update-request` → pending `content_changes`. Parsing plain language → structured before/after is stubbed.

Must not invent phone/email/address.

## 5. Mailchimp

Subscriber sync is owned by sibling repo `usm-website-backend`. `/dashboard/email` is a placeholder metrics view only.

## Rules

- Donor data (`donors`, `gifts`) and email-list PII are **never** sent to AI and are not allowed targets.
- Proposals are untrusted input: stored and rendered as text/JSON.
