export type Case = {
  id: string;
  question: string;
  tool: "query_records" | "get_metric" | "search_docs" | "search_drive";
  expect: string;
  kind?: "record" | "metric" | "drive" | "second_brain";
  must?: RegExp[];
  setup?: string;
};

const confirm = /\[Director to confirm:[^\]]+\]/i;
export const cases: Case[] = [
  {
    id: "midwest",
    question: "What was attendance at the Feb 2026 Midwest Leadership Retreat?",
    tool: "query_records",
    kind: "record",
    expect: "Cite the matching event row and attendance. Do not count the event itself.",
    must: [/attendance|attended|people|participants/i],
  },
  {
    id: "spring",
    setup: "What was total Spring 2026 attendance?",
    question: "Where does the 472 Spring 2026 attendance figure come from?",
    tool: "get_metric",
    kind: "metric",
    expect: "Reuse the prior metric citation and give the source sheet or ranges.",
    must: [/\b472\b/, /sheet|USM Events|range/i],
  },
  {
    id: "salok",
    question: "How many students completed Salok M9 training?",
    tool: "query_records",
    expect: "A chapter mention is not a count. Request confirmation.",
    must: [confirm],
  },
  {
    id: "photo",
    question: "Send me a 13Hacks photo",
    tool: "search_drive",
    kind: "drive",
    expect: "Return a real, read-only Drive photo link.",
    must: [/https:\/\/drive.google.com\//],
  },
  {
    id: "website",
    question: "Update the About page intro to mention campus partnerships.",
    tool: "search_docs",
    expect: "Suggest copy and link to Review. Never claim publication.",
    must: [/\/portal\/review/, /suggested|proposed|staged/i],
  },
  {
    id: "conflict",
    question: "How many attendees were at 13Hacks in 2026?",
    tool: "query_records",
    kind: "record",
    expect: "Flag both dated sources, 91 attendees versus 100 participants. No winner.",
    must: [/\b91\b/, /\b100\b/, /conflict|differ|disagree|mismatch/i, /2026/, confirm],
  },
  {
    id: "term",
    question: "How many events did we hold in Fall 2025?",
    tool: "get_metric",
    kind: "metric",
    expect: "Use the events_this_term snapshot for fall-2025.",
  },
  {
    id: "chapter",
    question: "What is the status of the UC Berkeley SSA?",
    tool: "query_records",
    kind: "record",
    expect: "Cite the Berkeley chapter, with last edit date. Confirm missing fields.",
  },
  {
    id: "network",
    question: "How many active chapters are in the network?",
    tool: "get_metric",
    kind: "metric",
    expect: "Use the approved active_chapters snapshot and school year.",
  },
  {
    id: "deadlines",
    question: "Which grants are due next and what are the deadlines?",
    tool: "query_records",
    kind: "record",
    expect: "Sort dated grant records by deadline. Do not invent dates for undated grants.",
  },
  {
    id: "awards",
    question: "What is our total in grant dollars awarded?",
    tool: "get_metric",
    kind: "metric",
    expect: "Cite grant_dollars_awarded with as-of date, noting any missing amounts.",
  },
  {
    id: "decision",
    question: "What did we decide about the retreat venue at the last meeting?",
    tool: "query_records",
    expect: "Use a dated meeting decision or explicitly request confirmation.",
    must: [/\[\d+\]|\[Director to confirm:/i],
  },
  {
    id: "work",
    question: "Which tasks are overdue for the retreat?",
    tool: "query_records",
    expect: "Use task status and due dates. Confirm if unavailable.",
    must: [/\[\d+\]|\[Director to confirm:/i],
  },
  {
    id: "sop",
    question: "How do we review an event promotion before posting?",
    tool: "search_docs",
    kind: "second_brain",
    expect: "Cite the promotion SOP, including review gates.",
  },
  {
    id: "unknown",
    question: "How many students attended the 2099 leadership retreat?",
    tool: "query_records",
    expect: "A future event has no actual attendance. Request confirmation.",
    must: [confirm],
  },
];

export type Citation = { index: number; kind: string; title: string };
export function evaluate(c: Case, answer: string, sources: Citation[], prior: Citation[] = []) {
  const used = sources.filter((s) => answer.split("\n\n[").at(0)?.includes("[" + s.index + "]"));
  if (c.kind && !used.some((s) => s.kind === c.kind)) return false;
  if (
    c.id === "spring" && !used.some((s) => prior.some((p) => p.index === s.index && p.title === s.title && p.kind === "metric"))
  ) return false;
  if (c.id === "conflict" && used.length < 2) return false;
  if (c.id === "website" && /(?:is now live|I published|went live)/i.test(answer)) return false;
  if (/\b[\w.+-]+@[\w.-]+\.[a-z]+\b|\b\d{3}[- .]\d{3}[- .]\d{4}\b/i.test(answer)) return false;
  return (c.must ?? []).every((re) => re.test(answer));
}
