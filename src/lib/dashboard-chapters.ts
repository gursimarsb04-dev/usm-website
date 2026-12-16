import { SSA_PUBLIC_COLUMNS } from './ssa-columns';
import { dashboardDb, isoDay, safe } from './dashboard';
import {
  HEALTH_WINDOW_DAYS,
  computeSsaHealth,
  leaderName,
  type ChapterHealthRow,
} from './ssa-health';

type SsaRow = {
  id: string;
  name: string;
  school: string | null;
  state: string | null;
  status: string | null;
  board_members: unknown;
};

/**
 * Chapters with health scores. Four plain queries joined in memory:
 * ssas, events (per ssa), wrapped_submissions (member proxy), support_requests.
 * See docs/SSA_HEALTH.md for the formula.
 */
export async function loadChapterHealth() {
  const db = dashboardDb();
  const since = isoDay(-HEALTH_WINDOW_DAYS);
  const now = new Date().toISOString();

  const [ssas, events, wrapped, help] = await Promise.all([
    safe<SsaRow>(db.from('ssas').select(SSA_PUBLIC_COLUMNS).order('name')),
    safe<{ ssa_id: string | null; starts_at: string }>(
      db.from('events').select('ssa_id, starts_at').not('ssa_id', 'is', null).lte('starts_at', now)
    ),
    safe<{ ssa_id: string; member_count: number | null; school_year: string }>(
      db.from('wrapped_submissions').select('ssa_id, member_count, school_year').order('school_year', { ascending: false })
    ),
    safe<{ ssa_id: string | null; status: string }>(db.from('support_requests').select('ssa_id, status')),
  ]);

  const eventsOk = !events.error;
  const lastEvent = new Map<string, string>();
  const recent = new Map<string, number>();
  for (const e of events.data) {
    if (!e.ssa_id) continue;
    if (!lastEvent.has(e.ssa_id) || e.starts_at > lastEvent.get(e.ssa_id)!) lastEvent.set(e.ssa_id, e.starts_at);
    if (e.starts_at.slice(0, 10) >= since) recent.set(e.ssa_id, (recent.get(e.ssa_id) ?? 0) + 1);
  }

  // Latest school year with a member_count wins (rows arrive newest first).
  const members = new Map<string, number>();
  for (const w of wrapped.data) {
    if (w.member_count !== null && !members.has(w.ssa_id)) members.set(w.ssa_id, w.member_count);
  }

  const helpTotal = new Map<string, number>();
  const helpHandled = new Map<string, number>();
  for (const h of help.data) {
    if (!h.ssa_id) continue;
    helpTotal.set(h.ssa_id, (helpTotal.get(h.ssa_id) ?? 0) + 1);
    if (h.status !== 'new') helpHandled.set(h.ssa_id, (helpHandled.get(h.ssa_id) ?? 0) + 1);
  }

  const rows: ChapterHealthRow[] = ssas.data.map(s => ({
    id: s.id,
    name: s.name,
    school: s.school,
    state: s.state,
    status: s.status,
    leader: leaderName(s.board_members),
    lastEvent: lastEvent.get(s.id) ?? null,
    health: computeSsaHealth({
      eventsLast90d: eventsOk ? recent.get(s.id) ?? 0 : null,
      memberCount: members.get(s.id) ?? null,
      helpTotal: helpTotal.get(s.id) ?? 0,
      helpHandled: helpHandled.get(s.id) ?? 0,
    }),
  }));

  return {
    rows,
    errors: [ssas.error, events.error, wrapped.error, help.error],
  };
}
