export const inputCls = 'w-full rounded-xl border border-teal/20 bg-white px-4 py-3 text-teal-ink focus:border-teal focus:outline-none focus:ring-2 focus:ring-gold/60';
export const labelCls = 'block text-sm font-semibold text-teal-ink mb-1';
export const primaryBtn = 'rounded-full bg-teal px-6 py-3 font-display font-semibold text-white transition-colors hover:bg-teal-ink disabled:opacity-60';
export const ghostBtn = 'rounded-full border-2 border-teal px-5 py-2 text-sm font-semibold text-teal transition-colors hover:bg-teal hover:text-white disabled:opacity-60';
export const cardCls = 'rounded-2xl border border-teal/10 bg-white p-6';

export async function api<T>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json?.error ?? 'Something went wrong' };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Network error. Please try again.' };
  }
}
