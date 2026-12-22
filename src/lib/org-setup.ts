// Pure helpers for /portal/setup: connecting an org's Google Sheets and Notion databases and
// mapping their columns. Writes the same org_sources.config the usm-metrics validator reads, and
// matches headers the same way it does (case and spacing ignored), so "Check headers" is honest.

export type HeaderRowConfig = {
  layout: 'header_row';
  tab_rule: 'current_year' | 'latest_year';
  columns: Record<string, string[]>;
  required: string[];
  identity: string;
  numeric?: string[];
};
export type PositionalConfig = {
  layout: 'positional';
  tab_rule: 'current_year' | 'latest_year';
  columns: Record<string, string>;
  required_any: string[];
  dates?: string[];
};
export type SheetConfig = HeaderRowConfig | PositionalConfig;

export type SourceTemplate = { key: string; kind: 'sheet' | 'notion'; name: string; hint: string | null; config: Record<string, unknown> };

export const TAB_RULES = ['current_year', 'latest_year'] as const;

export function norm(s: unknown): string {
  return String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** A Sheet ID from a full Google Sheets URL or the bare ID. */
export function parseSheetId(v: unknown): string | null {
  const s = String(v ?? '').trim();
  const m = s.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : null;
}

/** A Notion database / data source ID (32 hex, dashes optional), from a URL or bare. */
export function parseNotionId(v: unknown): string | null {
  const s = String(v ?? '').trim().replace(/-/g, '');
  const m = s.match(/([0-9a-f]{32})(?:\?|$)/i);
  return m ? m[1].toLowerCase() : null;
}

export function splitAliases(v: unknown): string[] {
  return Array.from(new Set(String(v ?? '').split(/[,\n]/).map((a) => norm(a)).filter(Boolean))).slice(0, 12);
}

/** Header cells from a pasted row (tabs, as copied from Sheets, or commas). */
export function splitHeaderRow(v: unknown): string[] {
  const s = String(v ?? '').split('\n')[0];
  return (s.includes('\t') ? s.split('\t') : s.split(',')).map((c) => c.trim());
}

export type Match = { field: string; header: string | null; required: boolean };

/** Which configured field each pasted header maps to, exactly as usm-metrics would map it. */
export function matchHeaders(cfg: HeaderRowConfig, headers: string[]): { matches: Match[]; missing: string[]; unused: string[] } {
  const used = new Set<number>();
  const matches = Object.entries(cfg.columns).map(([field, aliases]) => {
    const i = headers.findIndex((h, idx) => !used.has(idx) && aliases.some((a) => norm(a) === norm(h)));
    if (i >= 0) used.add(i);
    return { field, header: i >= 0 ? headers[i] : null, required: cfg.required.includes(field) };
  });
  return {
    matches,
    missing: matches.filter((m) => m.required && !m.header).map((m) => m.field),
    unused: headers.filter((h, i) => h && !used.has(i)),
  };
}

const KEY_RE = /^[a-z0-9_]{2,40}$/;
const FIELD_RE = /^[a-z][a-z0-9_]{0,30}$/;
const LETTER_RE = /^[A-Z]{1,2}$/;

export type SourceInput = { key: string; kind: 'sheet' | 'notion'; name: string; external_id: string; hint: string | null; config: Record<string, unknown> };
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * A source from the setup form. `template` is the pack's config for this kind of sheet; the form
 * only changes its aliases / letters and tab rule, so required fields and identity stay intact.
 */
export function parseSourceInput(b: Record<string, unknown>, template: Record<string, unknown> | null): Parsed<SourceInput> {
  const kind = b.kind === 'notion' ? 'notion' : b.kind === 'sheet' ? 'sheet' : null;
  if (!kind) return { ok: false, error: 'Pick Google Sheet or Notion' };
  const key = String(b.key ?? '').trim();
  if (!KEY_RE.test(key)) return { ok: false, error: 'Key: 2-40 lowercase letters, digits or underscores' };
  const name = String(b.name ?? '').trim();
  if (!name || name.length > 120) return { ok: false, error: 'Give the source a name (up to 120 characters)' };
  const hint = String(b.hint ?? '').trim().slice(0, 300) || null;
  const external_id = kind === 'sheet' ? parseSheetId(b.external) : parseNotionId(b.external);
  if (!external_id) return { ok: false, error: kind === 'sheet' ? 'Paste the Google Sheet link or ID' : 'Paste the Notion database link or ID' };
  if (kind === 'notion') return { ok: true, value: { key, kind, name, external_id, hint, config: {} } };

  if (!template || (template.layout !== 'header_row' && template.layout !== 'positional')) {
    return { ok: false, error: 'Start from one of the sheet templates' };
  }
  const tab_rule = TAB_RULES.includes(b.tab_rule as never) ? (b.tab_rule as HeaderRowConfig['tab_rule']) : (template.tab_rule as HeaderRowConfig['tab_rule']) ?? 'current_year';
  const fields = (b.columns ?? {}) as Record<string, unknown>;

  if (template.layout === 'header_row') {
    const t = template as unknown as HeaderRowConfig;
    const columns: Record<string, string[]> = {};
    for (const field of Object.keys(t.columns)) {
      if (!FIELD_RE.test(field)) return { ok: false, error: `Bad field ${field}` };
      const aliases = field in fields ? splitAliases(fields[field]) : t.columns[field];
      if (aliases.length) columns[field] = aliases;
    }
    for (const r of [...t.required, t.identity]) {
      if (!columns[r]?.length) return { ok: false, error: `Give at least one column name for "${r}"` };
    }
    return { ok: true, value: { key, kind, name, external_id, hint, config: { ...t, tab_rule, columns } } };
  }

  const t = template as unknown as PositionalConfig;
  const columns: Record<string, string> = {};
  for (const field of Object.keys(t.columns)) {
    const letter = String(field in fields ? fields[field] : t.columns[field]).trim().toUpperCase();
    if (!LETTER_RE.test(letter)) return { ok: false, error: `Column for "${field}" must be a letter like B` };
    columns[field] = letter;
  }
  if (new Set(Object.values(columns)).size !== Object.values(columns).length) return { ok: false, error: 'Two fields point at the same column' };
  return { ok: true, value: { key, kind, name, external_id, hint, config: { ...t, tab_rule, columns } } };
}
