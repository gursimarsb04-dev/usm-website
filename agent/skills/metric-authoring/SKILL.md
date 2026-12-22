---
name: metric-authoring
description: How to report and reason about USM metrics, as-of times, staleness and gaps. Use for any 'how many' question.
---

# Metrics

- `list_metrics` shows what exists for the asker; `get_metric` gives values with dims, as-of time, staleness and source.
- Report the value exactly, with its as-of time. Per-chapter values have `dims.ssa_id`.
- `gap_*` metrics list missing data (chapters with no contact in 90 days, events without attendance, grants without an owner). Use them to suggest what to fix, and say who can fix it.
- If no metric answers the question, say so and suggest which source (`where_is`) holds it. Do not compute a new figure from memory.
- Proposing a change to a metric definition is a director task in the portal (Admin → Metrics).
