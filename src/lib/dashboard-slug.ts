export const slugify = (t: string) =>
  t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'dashboard';
export const isSlug = (s: string) => /^[a-z0-9-]{2,60}$/.test(s);
export const DASHBOARD_AUDIENCES = [
  { key: 'staff', label: 'All staff', needsApproval: false },
  { key: 'director', label: 'Directors', needsApproval: false },
  { key: 'ssa', label: 'Chapter leaders', needsApproval: true },
  { key: 'funder', label: 'Funders (share links)', needsApproval: true },
  { key: 'public', label: 'Public', needsApproval: true },
] as const;
export const needsApproval = (audience: string) => DASHBOARD_AUDIENCES.find((a) => a.key === audience)?.needsApproval ?? true;
