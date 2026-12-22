# SSA health score

Shown on `/portal/chapters` (every chapter, staff), `/portal/chapter` (the leader's own
chapter) and as the network average on `/portal/command`. It is the `chapter_health`
metric: the view `metric_chapter_health` (`metrics/sql/chapter_health.sql`, migration 022),
refreshed hourly into `metric_snapshots` with one row per chapter (`dims.ssa_id`). It is a deliberately simple 0-100 number
built from data we already have; it is a prompt to check in, not a grade.

| Component | Weight | Source | Full marks |
| --- | --- | --- | --- |
| Recent events | 40 | `events` for the SSA in the last 90 days | 3 or more events (linear below) |
| Attendance / members proxy | 30 | latest `wrapped_submissions.member_count` | 25 or more members (linear below) |
| Responsiveness | 30 | `support_requests` (help requests) for the SSA | every request has moved past `new` |

## Missing data

A component only counts when the data behind it exists:

- events: counted whenever the events query succeeds (zero events is a real zero)
- members proxy: needs a `wrapped_submissions` row with `member_count`
- responsiveness: needs at least one help request

The score is `earned / available`, rescaled to 0-100, so a chapter with only
event data is still scored out of the 40 points we can measure. The UI marks
these as partial and shows coverage (e.g. "40% of signal"). If nothing is
measurable the score shows "—".

Real attendance numbers are not captured yet; when they are, swap them in for
the members proxy in `metrics/sql/chapter_health.sql` (and a new migration).
