// Academic terms, shared by usm-metrics (writes snapshots) and second-brain-rhythms (reads them).
// A term key looks like "spring-2026"; a school year like "2025-26" (fall 2025 + spring 2026).

/** School year a term belongs to: fall 2025 and spring 2026 are both "2025-26". */
export function schoolYearOf(term: string): string {
  const [season, y] = term.split("-");
  const year = Number(y);
  const start = season === "fall" ? year : year - 1;
  return start + "-" + String((start + 1) % 100).padStart(2, "0");
}

export function calendarYearOf(term: string): string {
  return term.split("-")[1];
}

/** The term a date falls in: Jan–May spring, Jun–Jul summer, Aug–Dec fall (New York calendar). */
export function termForDate(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric" })
    .formatToParts(d);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const season = month <= 5 ? "spring" : month <= 7 ? "summer" : "fall";
  return season + "-" + year;
}

