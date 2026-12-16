// `usm_admin` is the legacy admin role from before the role overhaul; it is
// treated as equivalent to `director` everywhere.
export type Role = 'director' | 'sevadaar' | 'ssa_leader' | 'viewer' | 'usm_admin';

export const ROLES: readonly Role[] = ['director', 'sevadaar', 'ssa_leader', 'viewer', 'usm_admin'];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** Unknown / missing roles collapse to the least-privileged one. */
export function normalizeRole(value: unknown): Role {
  return isRole(value) ? value : 'viewer';
}

export function isDirector(role: Role | null | undefined): boolean {
  return role === 'director' || role === 'usm_admin';
}

export function isSevadaar(role: Role | null | undefined): boolean {
  return role === 'sevadaar';
}

/** Staff portal: directors and sevadaars. */
export function canAccessDashboard(role: Role | null | undefined): boolean {
  return isDirector(role) || isSevadaar(role);
}

/** Chapter leader portal (and staff may view). */
export function canAccessSsaHome(role: Role | null | undefined): boolean {
  return role === 'ssa_leader' || canAccessDashboard(role);
}

/** Anyone with a portal home. */
export function canAccessPortal(role: Role | null | undefined): boolean {
  return canAccessDashboard(role) || role === 'ssa_leader';
}

export function homePathForRole(role: Role | null | undefined): string {
  if (canAccessPortal(role)) return '/portal';
  return '/';
}
