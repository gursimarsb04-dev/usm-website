// Alert rules (migration 025): threshold checks over metric_snapshots. Pure so it is unit tested.
// A rule posts only when it starts firing (not again while it stays over the threshold), and
// clears silently. Messages carry the metric's number only, never row details.

export interface AlertRule {
  id: string;
  name: string;
  metric_key: string;
  dims: Record<string, string>;
  op: "gt" | "gte" | "lt" | "lte" | "eq" | "ne";
  threshold: number;
  message: string | null;
  href: string | null;
  last_firing: boolean;
}

export interface Snapshot {
  metric_key: string;
  period: string;
  dims: Record<string, string>;
  value: number | null;
  computed_at: string;
}

export interface Evaluation {
  rule: AlertRule;
  value: number | null;
  period: string | null;
  firing: boolean;
  /** true only on the not-firing -> firing transition */
  notify: boolean;
}

const sameDims = (a: Record<string, string>, b: Record<string, string>) => {
  const ka = Object.keys(a ?? {});
  return ka.length === Object.keys(b ?? {}).length && ka.every((k) => String(b[k]) === String(a[k]));
};

export function compare(op: AlertRule["op"], value: number, threshold: number): boolean {
  switch (op) {
    case "gt": return value > threshold;
    case "gte": return value >= threshold;
    case "lt": return value < threshold;
    case "lte": return value <= threshold;
    case "eq": return value === threshold;
    case "ne": return value !== threshold;
  }
}

/** The newest snapshot for the rule's metric with exactly the rule's dims ({} = the total row). */
export function pickSnapshot(rule: AlertRule, snaps: Snapshot[]): Snapshot | null {
  const rows = snaps.filter((s) => s.metric_key === rule.metric_key && sameDims(s.dims ?? {}, rule.dims ?? {}));
  rows.sort((a, b) => (a.computed_at < b.computed_at ? 1 : a.computed_at > b.computed_at ? -1 : b.period.localeCompare(a.period)));
  return rows[0] ?? null;
}

export function evaluate(rules: AlertRule[], snaps: Snapshot[]): Evaluation[] {
  return rules.map((rule) => {
    const s = pickSnapshot(rule, snaps);
    // A missing or errored number never fires: an alert must point at a real value.
    const value = s?.value ?? null;
    const firing = value !== null && compare(rule.op, Number(value), Number(rule.threshold));
    return { rule, value, period: s?.period ?? null, firing, notify: firing && !rule.last_firing };
  });
}

export function renderMessage(e: Evaluation, label: string, siteUrl: string | null): string {
  const tpl = e.rule.message?.trim() || "{label}: {value}";
  const text = tpl
    .replaceAll("{label}", label)
    .replaceAll("{value}", e.value === null ? "unavailable" : String(Number(e.value)))
    .replaceAll("{threshold}", String(Number(e.rule.threshold)))
    .replaceAll("{period}", e.period ?? "");
  const link = e.rule.href && siteUrl ? ` <${siteUrl.replace(/\/$/, "")}${e.rule.href}|Open>` : "";
  return text + link;
}

export function buildAlertPost(evals: Evaluation[], labels: Record<string, string>, siteUrl: string | null): string | null {
  const due = evals.filter((e) => e.notify);
  if (!due.length) return null;
  return ["*Alerts*", ...due.map((e) => "• " + renderMessage(e, labels[e.rule.metric_key] ?? e.rule.metric_key, siteUrl))].join("\n");
}
