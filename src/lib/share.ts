// Funder share links: the token is shown once and only its SHA-256 is stored (migration 025).
import { createHash, randomBytes } from 'node:crypto';
import type { DashboardSpec } from './dashboard-spec';

export const newShareToken = () => randomBytes(24).toString('base64url');
export const hashShareToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const isShareToken = (t: string) => /^[A-Za-z0-9_-]{20,64}$/.test(t);

/** Metrics a share link may show: the dashboard's widgets that are public_safe or listed on the link. */
export function shareableMetrics(spec: DashboardSpec, publicSafe: Set<string>, listed: string[]): Set<string> {
  const extra = new Set(listed);
  return new Set(spec.widgets.map((w) => w.metric).filter((k) => publicSafe.has(k) || extra.has(k)));
}

/** A spec with only the shareable widgets (row links and actions removed: viewers are outside the portal). */
export function shareSpec(spec: DashboardSpec, allowed: Set<string>): DashboardSpec {
  return {
    ...spec,
    widgets: spec.widgets
      .filter((w) => allowed.has(w.metric))
      .map(({ href: _h, row_href: _r, action: _a, ...w }) => w),
  };
}
