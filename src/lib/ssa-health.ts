// SSA health score (0-100). Documented in docs/SSA_HEALTH.md.
//
//   Recent events        40 pts   events in the last 90 days: 3+ events = full marks,
//                                 linear below that (0 events = 0 pts).
//   Attendance / members 30 pts   proxy from the latest wrapped_submissions row:
//                                 member_count, 25+ members = full marks, linear below.
//                                 (Real attendance isn't captured yet.)
//   Responsiveness       30 pts   share of the chapter's help requests (support_requests)
//                                 that have moved past 'new' (in_review/approved/done/declined).
//
// A component is only "available" when we have the data behind it:
//   events         -> available whenever the events query succeeded
//   members proxy  -> needs a wrapped_submissions row with member_count
//   responsiveness -> needs at least one help request
// The score is earned / available, rescaled to 0-100, so a chapter with partial
// data still gets a meaningful number. `coverage` is the share of the 100 points
// that were measurable. With no available components the score is null ("—").

export const HEALTH_WEIGHTS = { events: 40, members: 30, responsiveness: 30 } as const;
export const EVENTS_FULL_MARKS = 3;
export const MEMBERS_FULL_MARKS = 25;
export const HEALTH_WINDOW_DAYS = 90;

export type HealthInputs = {
  eventsLast90d: number | null;
  memberCount: number | null;
  helpTotal: number;
  helpHandled: number;
};

export type HealthResult = {
  score: number | null;
  coverage: number;
  parts: { events: number | null; members: number | null; responsiveness: number | null };
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function computeSsaHealth(i: HealthInputs): HealthResult {
  const events =
    i.eventsLast90d === null ? null : clamp01(i.eventsLast90d / EVENTS_FULL_MARKS) * HEALTH_WEIGHTS.events;
  const members =
    i.memberCount === null ? null : clamp01(i.memberCount / MEMBERS_FULL_MARKS) * HEALTH_WEIGHTS.members;
  const responsiveness =
    i.helpTotal > 0 ? clamp01(i.helpHandled / i.helpTotal) * HEALTH_WEIGHTS.responsiveness : null;

  let earned = 0;
  let available = 0;
  if (events !== null) { earned += events; available += HEALTH_WEIGHTS.events; }
  if (members !== null) { earned += members; available += HEALTH_WEIGHTS.members; }
  if (responsiveness !== null) { earned += responsiveness; available += HEALTH_WEIGHTS.responsiveness; }

  return {
    score: available === 0 ? null : Math.round((earned / available) * 100),
    coverage: available,
    parts: { events, members, responsiveness },
  };
}

export function healthTone(score: number | null): 'good' | 'ok' | 'low' | 'none' {
  if (score === null) return 'none';
  if (score >= 70) return 'good';
  if (score >= 40) return 'ok';
  return 'low';
}

export type ChapterHealthRow = {
  id: string;
  name: string;
  school: string | null;
  state: string | null;
  status: string | null;
  leader: string | null;
  lastEvent: string | null;
  health: HealthResult;
};

/** Pull the leader's name out of ssas.board_members ([{name, role}]). */
export function leaderName(board: unknown): string | null {
  if (!Array.isArray(board) || !board.length) return null;
  const members = board.filter((b): b is { name?: string; role?: string } => !!b && typeof b === 'object');
  const lead =
    members.find(m => /president|chair|lead/i.test(m.role ?? '')) ?? members[0];
  return lead?.name?.trim() || null;
}
