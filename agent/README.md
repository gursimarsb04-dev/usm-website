# USM Coworker (Managed Agents)

The Slack bot can hand questions to a Claude Managed Agent instead of answering itself. That path is **off by default**: nothing here changes how the bot behaves until a director turns it on.

## How it fits

```
Slack ─▶ second-brain-slack ──(AGENT_RUNTIME=managed?)──▶ usm-agent ──▶ Managed Agents session
              │  no / over budget / not linked / error                       │
              └──────────── legacy single-shot answer (unchanged)            ▼
                                                              usm-mcp (tools, as the asker)
                                                                             │
                                                     agent_tool() in Postgres: policy, scope,
                                                     daily limits; writes → approvals only
```

- **usm-mcp** (`supabase/functions/usm-mcp`): an MCP server. Each run gets a short-lived signed token naming the asker and the run. Every call goes through the `agent_tool()` SQL function, which checks `agent_policies`, runs reads as the asker (so portal RLS and chapter scope apply), turns writes into approvals, and logs to `agent_tool_calls`. All output is PII-redacted.
- **usm-agent** (`supabase/functions/usm-agent`): runs one turn on a session per Slack thread. It holds the session's vault credential (the run token), caps the session's budget per turn, and records cost in `agent_runs`.
- **Budget**: `agent_configs.monthly_budget_cents` (default $50). At 80% of the month's spend new questions go to the legacy bot; at 100% the bot says the budget is used up. `per_run_cents` caps one turn.
- **Approvals**: the agent can only propose (`propose_record_change`, `propose_grant_stage`, `propose_dashboard`, `propose_email_draft`). Directors approve in the portal Review queue; Sikhi content also needs a Sikhi reviewer.

## Files

| Path | What |
|---|---|
| `agents/usm-coworker.md` | Agent config (frontmatter) and system prompt (body) |
| `environments/usm.yaml` | The environment sessions run in |
| `skills/*/SKILL.md` | 9 skills: voice, zero invention, Sikhi gate, Draft Zero, LOI, grant discovery, metrics, dashboards, onboarding. Taken from the legacy bot's rules in `second-brain-slack/prompt.ts` |
| `parity/questions.json` | 20 questions for the cost spike |

## Go live

1. Apply migrations through `026_agent.sql`.
2. Set function secrets (`supabase secrets set ...`):
   - `AGENT_RUN_TOKEN_SECRET`: a random string of 32+ characters (`openssl rand -hex 32`).
   - `USM_MCP_URL`: `https://<project>.supabase.co/functions/v1/usm-mcp`.
   - `SITE_URL`: the portal's origin, for Review links.
   - `ANTHROPIC_API_KEY` is already set for the bot.
3. Deploy: `supabase functions deploy usm-mcp --no-verify-jwt` (it checks its own run token), `supabase functions deploy usm-agent`, and redeploy `second-brain-slack`.
4. Create the agent and environment. If the URL in `agents/usm-coworker.md` is not your project's, change it first. Then:
   ```bash
   ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
   cd agent && ant apply
   ```
   Copy the `agent_...` and `env_...` IDs from `claude-lock.json` into the portal: **Admin → Agent**.
   The default model is Claude Opus 5.6, which needs 30-day data retention on the Anthropic organization. Under zero data retention, use `claude-opus-5-5` instead (change it in the agent file and in Admin → Agent).
5. In **Admin → Agent**, link each staff member's Slack user ID (Slack profile → ⋯ → Copy member ID). Unlinked people keep getting the legacy bot.
6. Run the cost spike before switching on (see below).
7. Switch on: set `AGENT_RUNTIME=managed` on `second-brain-slack`, and set the runtime to **Managed** in Admin → Agent (for everything, or one channel). To switch off, set either back.

## Phase 4: proactive coworker

All of this is off until the runtime is Managed (step 7 above).

- **Portal chat** (`/portal/ask`, staff): ask questions or paste meeting notes. It runs as the signed-in person (`usm-agent` sync mode via `/api/agent`). Notes become one `task_create` approval; the tasks exist only after a director approves, and Revert removes them. When the agent is off or over budget the page says so and points to Slack.
- **Dashboards**: when the agent drafts one (`propose_dashboard`), its reply links to `/portal/d/<slug>?preview=1`, which the asker and directors can open before approval.
- **Scheduled posts**: set `AGENT_ROUTINES` on `second-brain-rhythms` to a comma-separated list of `leadership_pulse` (ops digest), `grants_deadline_countdown` (deadline scan), `grants_weekly_digest`, `freshness_sweeper` (data-gap report), and pick a director under **Scheduled posts run as** in Admin → Agent. The rhythm builds its usual post, gives the agent those figures, and posts the agent's version only if every number in it appears in the figures or a tool result; otherwise it posts the template as before. Dedup, run log and channels are unchanged. The agent can take up to about 2 minutes, so enable one job at a time and watch `slack_rhythm_runs.detail.written_by`.
- **"What we know" summaries**: `usm-summaries` (hourly via `invoke_usm_summaries()`) writes 2-4 sentences per person/organization from that record's own fields and timeline only (never private contact fields), with `claude-haiku-5-5` (override with `USM_SUMMARY_MODEL`). A summary containing a figure that is not in the record is not stored. Record pages show it under the existing facts.
- **Skill changes**: a director can ask the agent to `propose_skill_change`. Approved text lands in `agent_skills`; run `scripts/sync-skills.ts`, review the diff in `agent/skills/`, commit, then `ant apply`. Changes to `sikhi-gate`, or text about Gurbani, need a Sikhi reviewer.

Go-live for Phase 4: apply `027_coworker.sql`; deploy `usm-summaries --no-verify-jwt` (needs `CRON_SECRET`, `ANTHROPIC_API_KEY`) and redeploy `usm-agent`, `usm-mcp`, `second-brain-rhythms`; set `SUPABASE_SERVICE_ROLE_KEY` on Vercel if it is not already there (the Ask page uses it to reach `usm-agent`); run `ant apply` again so the agent's prompt mentions the new tools.

## Cost spike

```bash
cd supabase/functions
DENO_NO_PACKAGE_JSON=1 deno run --node-modules-dir=none -A ../../scripts/agent-cost-spike.ts \
  --profile <a director's profile id> --out /tmp/spike.json
```

It runs every parity question through both paths and prints cost, median latency, citations, and any figure in an answer that is not in the sources that run saw. Managed runs are logged in `agent_runs` (trigger `spike`) and count against the monthly budget.
