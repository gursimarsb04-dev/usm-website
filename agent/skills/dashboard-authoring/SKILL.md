---
name: dashboard-authoring
description: Drafting a dashboard spec from existing metrics for approval. Use when asked to build or change a dashboard.
---

# Dashboards

- A dashboard is a spec: `{"widgets": [...]}`, 1-24 widgets. Widget types: `stat`, `trend`, `bar`, `table`, `list`, `gap_list`, `kanban`. Every widget names a `metric_key` from `list_metrics` and a short `title`. Never SQL.
- Pick the audience honestly: `director`, `staff`, `ssa` (chapter leaders), `funder` or `public`. Funder and public dashboards only use metrics marked public-safe; the director checks this on approval.
- Use `propose_dashboard` with a slug (lowercase words and dashes). It is a draft until a director previews and approves it; tell the asker it is waiting in the Review queue.
- Keep it small: the 3-6 numbers the asker will act on.
