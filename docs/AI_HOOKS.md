# AI hooks

External AI agents can *propose* content changes; they can never publish them.

## Flow

1. Agent POSTs a proposal to `/api/ai/webhook`.
2. A `content_changes` row is created with `source = 'ai'`, `approved = null`.
3. A Director reviews it at `/dashboard/ai` and approves or rejects it
   (`POST /api/dashboard/content-changes/:id`, directors only).
4. Applying approved changes to live content is a separate step (not done by the
   webhook or the review route).

## Webhook contract

`POST /api/ai/webhook`

Headers:

- `Authorization: Bearer <AI_WEBHOOK_SECRET>` (server env var; the endpoint
  returns 503 if it is unset)
- `Content-Type: application/json`

Body:

```json
{
  "helper": "blog-drafter",
  "target_table": "blog_posts",
  "target_id": "optional row id",
  "field": "optional column name",
  "summary": "One-line description of the change",
  "proposed_value": "The proposed new content"
}
```

`helper`, `target_table`, `summary` and `proposed_value` are required.
`target_table` must be one of: `ssas`, `events`, `blog_posts`, `resources`,
`opportunities`, `programs`.

Responses: `201 { ok, id, status: "pending_review" }`, `400` invalid body,
`401` bad secret, `503` webhook not configured.

## Review route

`POST /api/dashboard/content-changes/:id` with `{ "decision": "approve" | "reject" }`.
Requires a signed-in Director. Sets `approved`, `reviewed_by`, `reviewed_at`.
Returns 404 if the change is missing or already reviewed.

## Rules

- Donor data (`donors`, `gifts`) is never sent to AI and is not an allowed target.
- Proposals are untrusted input: they are stored as text and rendered as text.

## Expected `content_changes` columns (migration 011)

`id, source, target_table, target_id, field, summary, proposed_value, proposed_by,
approved (bool, null = pending), reviewed_by, reviewed_at, created_at`
