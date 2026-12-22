// The template pack's sheet templates, offered by /portal/setup. Source of truth:
// templates/nonprofit-ops/pack.json (regenerate with scripts/export-pack.ts).
import pack from '../../templates/nonprofit-ops/pack.json';
import type { SourceTemplate } from './org-setup';

export const SOURCE_TEMPLATES = (pack.source_templates ?? []) as unknown as SourceTemplate[];
export const PACK_COUNTS = {
  metrics: pack.metrics.length, dashboards: pack.dashboards.length, playbooks: pack.playbooks.length,
  alerts: pack.alert_rules.length, skills: (pack as { skills?: unknown[] }).skills?.length ?? 0,
};
export function templateFor(key: string | null | undefined): SourceTemplate | null {
  return SOURCE_TEMPLATES.find((t) => t.key === key) ?? null;
}
