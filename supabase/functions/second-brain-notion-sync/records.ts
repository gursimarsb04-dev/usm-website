import { type Dataset } from "../_shared/records.ts";
import { redactPII } from "../second-brain-slack/pii.ts";

const privateField =
  /e[ -]?mail|phone|mobile|address|birth|\bdob\b|payment|bank|routing|account number|card (number|details)|cvv|venmo|paypal|zelle|iban|swift code|ssn/i;
export const clean = (text: string) => redactPII(text).text;

// Store property names, including withheld fields, but never Notion user details,
// signed download URLs, email, phone, birthday, address or payment fields.
// deno-lint-ignore no-explicit-any
export function safeProperties(raw: Record<string, any>, display: (p: any) => string) {
  return Object.fromEntries(
    Object.entries(raw).map(([name, p]) => {
      const key = /^[a-z _-]+$/i.test(name) ? name : clean(name);
      if (privateField.test(name.replaceAll("_", " ")) || ["email", "phone_number"].includes(p?.type)) return [key, null];
      if (p?.type === "files") return [key, clean(p.files.map((f: { name: string }) => f.name).join(", "))];
      if (p?.type === "relation") return [key, p.relation.map((r: { id: string }) => r.id).join(", ")];
      if (p?.type === "checkbox") return [key, p.checkbox ? "Yes" : "No"];
      const v = p?.type === "formula" || p?.type === "rollup" ? p[p.type] : p;
      const text = v?.type === "array"
        ? v.array.map(display).join(", ")
        : ["string", "created_time", "last_edited_time"].includes(v?.type)
        ? v[v.type]
        : display(v);
      return [key, text == null ? null : clean(String(text).trim()) || null];
    }),
  ) as Record<string, string | null>;
}

export function typedFields(dataset: Dataset, props: Record<string, string | null>) {
  const normalized = new Map(Object.entries(props).map(([k, v]) => [k.toLowerCase().replace(/[^a-z0-9]/g, ""), v]));
  const field = (...keys: string[]) => keys.map((k) => normalized.get(k)).find(Boolean) ?? null;
  const date = (...keys: string[]) => field(...keys)?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null;
  const number = (keys: string[], amount = false) => {
    const v = field(...keys)?.replace(/[$,]/g, "");
    if (!v || !/^\d+(?:\.\d+)?$/.test(v) || !Number.isFinite(Number(v))) return null;
    return amount || (Number.isInteger(Number(v)) && Number(v) <= 2147483647) ? Number(v) : null;
  };
  const kind = field("kind", "type", "assettype", "fundertype");
  const stage = field("stage");
  const last_contact = date("lastcontact", "lastcontacted", "lasttouch");
  const start = field("eventdate", "date", "dates", "startdate");
  const specific = {
    events: {
      event_date: date("eventdate", "date", "dates", "startdate"),
      end_date: date("enddate") ?? start?.match(/ to (\d{4}-\d\d-\d\d)/)?.[1] ?? null,
      attendance: number([
        "attendance",
        "actualattendance",
        "attendees",
        "totalattendance",
        "attendancecount",
        "attended",
        "numberofattendees",
        "totalattendees",
        "participants",
      ]),
      term: field("term", "semester", "season"),
      location: field("location", "venue", "city"),
    },
    chapters: {
      school: field("school", "university", "campus", "college"),
      region: field("region", "state"),
      last_contact,
      members: number(["members", "membercount", "membership"]),
    },
    grants: {
      deadline: date("deadline", "duedate", "applicationdeadline"),
      amount: number(["amount", "amountrequested"], true),
      stage,
      program: field("program"),
    },
    funders: { kind, stage, last_contact },
    meetings: { meeting_date: date("meetingdate", "date"), decision: field("decision", "decisions", "outcome", "keydecisions") },
    tasks: {
      due_date: date("duedate", "due", "deadline"),
      priority: field("priority"),
      completed: field("completed", "done") ? field("completed", "done") === "Yes" : null,
    },
    assets: {
      kind,
      asset_date: date("assetdate", "date", "eventdate"),
      participants: number(["participants", "attendance", "attendees"]),
    },
  }[dataset];
  const year = field("year", "calendaryear")?.match(/^(?:19|20)\d\d$/)?.[0] ??
    (dataset === "events" ? start?.match(/^\d{4}/)?.[0] : null);
  return { status: field("status"), currency: field("currency"), year: year ? Number(year) : null, ...specific };
}
