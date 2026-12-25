export const DATASETS = {
  events: ["event_date", "end_date", "attendance", "term", "location"],
  chapters: ["school", "region", "last_contact", "members"],
  grants: ["deadline", "amount", "stage", "program"],
  funders: ["kind", "stage", "last_contact"],
  meetings: ["meeting_date", "decision"],
  tasks: ["due_date", "priority", "completed"],
  assets: ["kind", "asset_date", "participants"],
} as const;
export type Dataset = keyof typeof DATASETS;
export const SYNC_KEY = "notion_sync_v2";
export const LABELS: Record<string, Dataset> = {
  Events: "events",
  "Chapters (SSAs)": "chapters",
  Grants: "grants",
  "Funders & Partners": "funders",
  "Meetings & Decisions": "meetings",
  Tasks: "tasks",
  "Reusable Assets": "assets",
};
