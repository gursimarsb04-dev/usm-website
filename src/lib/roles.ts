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

/** Staff dashboard (/dashboard): directors and sevadaars. */
export function canAccessDashboard(role: Role | null | undefined): boolean {
  return isDirector(role) || isSevadaar(role);
}

/** Chapter leader home (/ssa). Staff may also view it. */
export function canAccessSsaHome(role: Role | null | undefined): boolean {
  return role === 'ssa_leader' || canAccessDashboard(role);
}

export function homePathForRole(role: Role | null | undefined): string {
  if (canAccessDashboard(role)) return '/dashboard';
  if (role === 'ssa_leader') return '/ssa';
  return '/';
}
