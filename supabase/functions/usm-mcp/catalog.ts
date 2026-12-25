// The tools usm-mcp offers. Names match agent_policies.tool; the policy row decides who may use each
// one and how. kind: read = answered by agent_tool() in SQL; external = knowledge/Drive tools run here
// after agent_tool() says yes; write = proposals (always an approval row, never a direct change).

import { RECORD_TOOLS } from "../second-brain-slack/evidence.ts";

export type ToolKind = "read" | "external" | "write";

export interface ToolDef {
  name: string;
  kind: ToolKind;
  description: string;
  inputSchema: Record<string, unknown>;
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required,
});
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });
const UUID = { type: "string", pattern: "^[0-9a-fA-F-]{36}$" };
const RECORD_TYPES = ["person", "organization", "grant", "project", "task"];
const GRANT_STAGES = ["research", "selected", "waiting_approval", "draft_zero", "consulting_review", "submitted", "awarded", "declined", "reporting_due"];
const WORKFLOWS = ["answer", "grants", "ads", "website", "event"];

export const TOOLS: ToolDef[] = [
  ...RECORD_TOOLS.filter(t => t.name !== "get_metric").map(t => ({
    name: t.name, description: t.description, kind: "external" as const, inputSchema: t.input_schema,
  })),
  {
    name: "search_brain",
    kind: "external",
    description: "Search USM's Second Brain (vetted docs first, then braindumps). Returns numbered excerpts with source, trust " +
      "level and currency. Cite excerpts by number. Prefer Current + verified sources; never present Outdated ones as current.",
    inputSchema: obj({ query: str("What to look for, in plain words."), workflow: str("Optional focus.", { enum: WORKFLOWS }) }, ["query"]),
  },
  {
    name: "search_drive",
    kind: "external",
    description: "Search USM's Google Drive by keywords. Returns up to 15 files with id, type, modified date and link.",
    inputSchema: obj({
      query: str("Short distinctive keywords."),
      mime_type_filter: str("Narrow to one type.", { enum: ["spreadsheet", "doc", "folder", "image", "pdf", "slides", "any"] }),
    }, ["query"]),
  },
  {
    name: "list_drive_folder",
    kind: "external",
    description: "List up to 25 items in a Google Drive folder.",
    inputSchema: obj({ folder_id: str("Drive folder id."), mime_type_filter: str("Optional type filter.", { enum: ["spreadsheet", "doc", "folder", "image", "pdf", "slides", "any"] }) }, ["folder_id"]),
  },
  {
    name: "read_sheet",
    kind: "external",
    description: "Read a Google Sheet live. Without range: every tab name and size plus the first 50 rows of the first tab.",
    inputSchema: obj({ spreadsheet_id: str("Sheet id from search_drive or where_is."), range: str("Optional A1 range including the tab name.") }, ["spreadsheet_id"]),
  },
  {
    name: "read_drive_doc",
    kind: "external",
    description: "Read the text of a Google Doc.",
    inputSchema: obj({ file_id: str("Doc id from search_drive.") }, ["file_id"]),
  },
  {
    name: "where_is",
    kind: "read",
    description: "Where a kind of information lives (portal page, Sheet, Drive folder, Notion). Use before guessing a source.",
    inputSchema: obj({ query: str("Topic, e.g. 'attendance' or 'grant budgets'."), limit: { type: "integer", minimum: 1, maximum: 25 } }, ["query"]),
  },
  {
    name: "list_metrics",
    kind: "read",
    description: "The metrics the asker may see, with keys and descriptions. Cite exact snapshot or record rows for numbers. Flag conflicting values with dates.",
    inputSchema: obj({}),
  },
  {
    name: "get_metric",
    kind: "read",
    description: "One metric's latest values with as-of time, whether it is stale, and where it came from. Quote the as-of time with the number.",
    inputSchema: obj({ key: str("Metric key from list_metrics."), period: str("Optional period, e.g. 'all', 'last-90d', '2025-26'.") }, ["key"]),
  },
  {
    name: "find_records",
    kind: "read",
    description: "Find people, organizations, grants, projects or tasks the asker may see. Contact details are never returned.",
    inputSchema: obj({
      type: str("Record type.", { enum: RECORD_TYPES }),
      query: str("Optional name or tag to match."),
      stage: str("Grants only: filter by stage.", { enum: GRANT_STAGES }),
      status: str("Tasks only: filter by status."),
      limit: { type: "integer", minimum: 1, maximum: 25 },
    }, ["type"]),
  },
  {
    name: "get_record",
    kind: "read",
    description: "One record with its links and the last 10 activity entries. Contact details are never returned.",
    inputSchema: obj({ type: str("Record type.", { enum: ["person", "organization", "grant", "project"] }), id: UUID }, ["type", "id"]),
  },
  {
    name: "my_work",
    kind: "read",
    description: "The asker's open tasks, approvals waiting on them (directors) and the status of what they asked for.",
    inputSchema: obj({}),
  },
  {
    name: "propose_record_change",
    kind: "write",
    description: "Propose a change to a person or organization (next step, stage, tags, owner, notes...). Creates an approval; " +
      "nothing changes until a director approves it. Tell the asker it is waiting for approval.",
    inputSchema: obj({
      type: str("Record type.", { enum: ["person", "organization"] }),
      id: UUID,
      patch: { type: "object", description: "Fields to change, e.g. {\"next_step\": \"Send the deck\"}." },
      summary: str("One line a director will read in the Review queue."),
    }, ["type", "id", "patch", "summary"]),
  },
  {
    name: "propose_grant_stage",
    kind: "write",
    description: "Propose moving a grant to another stage. Creates an approval; the stage changes only when a director approves.",
    inputSchema: obj({ grant_id: UUID, stage: str("New stage.", { enum: GRANT_STAGES }), summary: str("Why, in one line.") }, ["grant_id", "stage", "summary"]),
  },
  {
    name: "propose_dashboard",
    kind: "write",
    description: "Draft a dashboard from existing metrics and ask for approval. Widgets: stat, trend, bar, table, list, gap_list, " +
      "kanban; each names a metric_key from list_metrics. A director previews and approves it before anyone else sees it.",
    inputSchema: obj({
      slug: str("Lowercase words and dashes, 2-60 chars.", { pattern: "^[a-z0-9-]{2,60}$" }),
      title: str("Short title."),
      description: str("One sentence."),
      audience: str("Who it is for.", { enum: ["director", "staff", "ssa", "funder", "public"] }),
      spec: { type: "object", description: "{\"widgets\": [{\"type\": \"stat\", \"metric_key\": \"...\", \"title\": \"...\"}]}" },
      summary: str("One line for the Review queue."),
    }, ["slug", "title", "audience", "spec"]),
  },
  {
    name: "propose_email_draft",
    kind: "write",
    description: "Draft an email for a director to approve. It is never sent by the agent. Use record ids, never email addresses. " +
      "Anything quoting Gurbani or about Sikhi goes to a Sikhi reviewer first.",
    inputSchema: obj({
      subject: str("Subject line."),
      body: str("Plain-text body. No personal contact details."),
      to: { type: "object", description: "{\"type\": \"person\" | \"organization\", \"id\": \"<uuid>\"}" },
      sikhi_review: { type: "boolean", description: "True if it quotes Gurbani or speaks about Sikhi." },
      summary: str("One line for the Review queue."),
    }, ["subject", "body"]),
  },
  {
    name: "get_record_summary",
    kind: "read",
    description: "The cached \"What we know\" summary of a person or organization, built only from that record's own fields and timeline. " +
      "Says when it was made and whether it is stale. Use get_record for the facts themselves.",
    inputSchema: obj({
      type: { type: "string", enum: ["person", "organization"] },
      id: str("Record id (uuid)."),
    }, ["type", "id"]),
  },
  {
    name: "propose_tasks",
    kind: "write",
    description: "Propose 1-20 new tasks, e.g. the action items in meeting notes. A director approves them in Review before they exist. " +
      "Only use owners, projects and chapters you found with find_records or my_work; leave due_date out unless the notes give a date.",
    inputSchema: obj({
      tasks: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: obj({
          title: str("What needs doing (at most 200 characters)."),
          description: str("Optional detail, from the notes."),
          due_date: str("YYYY-MM-DD, only if stated."),
          owner_id: str("Profile id of the person who owns it."),
          project_id: str("Project id."),
          ssa_id: str("Chapter id."),
        }, ["title"]),
      },
      source: str("Where these came from, e.g. \"Leadership call notes\"."),
      summary: str("One line for the Review queue."),
    }, ["tasks"]),
  },
  {
    name: "propose_skill_change",
    kind: "write",
    description: "Propose new text for one of your skills (e.g. a rule a director keeps correcting). Directors only. " +
      "Give the whole new SKILL.md body, not a diff. Changes to sikhi-gate always go to a Sikhi reviewer.",
    inputSchema: obj({
      skill: str("Skill name, e.g. usm-voice."),
      body: str("The complete new skill text (Markdown)."),
      description: str("Optional new one-line description."),
      summary: str("Why: one line for the Review queue."),
    }, ["skill", "body"]),
  },
];

export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));
