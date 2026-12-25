# USM marketing team (Claude for Nonprofits)

The AI side of USM marketing runs on USM's Claude for Nonprofits plan, not on custom code.
Plan: https://claude.ai/artifact/LURuT7GevHK8RMTxSgeFPu

| Role | Where it runs | File |
|---|---|---|
| Content Studio | Shared Claude Project | [`content-studio.md`](content-studio.md) |
| Marketing Analyst | Claude Code routine, Mondays | [`routine-weekly-pulse.md`](routine-weekly-pulse.md) |
| Newsletter Editor | Claude Code routine, first Monday of the month | [`routine-newsletter.md`](routine-newsletter.md) |
| Ad Grants Manager | Not set up yet (Grok has Ads access for now) | |
| Blog Editor | Phase 2 | |

## Ground rules for every role

- **Where work lives:** the Notion database **USM Content Calendar & Library**. One row per post per channel. Status goes Idea → Draft → Approved → Scheduled → Posted.
- **AI only creates Idea or Draft rows.** Gursimar Singh (marketing lead) approves and publishes everything. Nothing posts automatically.
- **Google Drive is read-only.** Never create, edit, move or share Drive files.
- **The rules come from the skills in `agent/skills/`:** `usm-voice`, `zero-invention` and `sikhi-gate`. The role files restate them for tools that can't load skills.
- **Routines run on the tech email's Claude seat,** not on a person's seat, so they keep running when people change.

## Setup checklist (claude.ai, admin)

1. Enable connectors: Notion, Canva, Google Drive, Slack.
2. Create the "Content Studio" Project and paste the instructions block from `content-studio.md`.
3. Create the two routines from the routine files, signed in as the tech email.
4. Install Claude in Slack and create the channel the routines post to (see the routine files).
