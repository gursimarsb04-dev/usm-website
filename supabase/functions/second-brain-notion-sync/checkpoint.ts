// Per-page attempts survive cron invocations in automation_state. A transport
// failure for the entire ingest request must never consume a page attempt.
const MAX_ATTEMPTS = 3;
type Page = { id: string; last_edited_time: string };

type IngestResult = { ok: boolean };

export async function syncBatch<T extends Page, I>(
  pages: T[],
  state: Record<string, string>,
  build: (page: T) => Promise<I>,
  ingest: (items: I[]) => Promise<IngestResult[]>,
  healthyControl?: () => Promise<boolean>,
) {
  const pending: { page: T; item: I }[] = [];
  const failed = new Map<T, string>();
  const key = (p: T) => "attempt:" + p.id;
  for (const page of pages) {
    if (Number(state[key(page)]) >= MAX_ATTEMPTS) {
      failed.set(page, "previous failure");
      continue;
    }
    try {
      pending.push({ page, item: await build(page) });
    } catch {
      failed.set(page, "Notion read or mirror upsert");
    }
  }
  if (pending.length) {
    let results: IngestResult[] = [];
    try {
      results = await ingest(pending.map((p) => p.item));
      if (results.length !== pending.length) throw new Error("Incomplete ingest response");
    } catch {
      // A worker crash hides which page failed. Replay idempotent upserts
      // individually and limit concurrency to one worker at a time.
      results = [];
      for (const { item } of pending) {
        try {
          const [result] = await ingest([item]);
          results.push({ ok: result?.ok === true });
        } catch {
          results.push({ ok: false });
        }
      }
    }
    for (const [i, { page }] of pending.entries()) {
      if (!results[i]?.ok) failed.set(page, "chunk ingest");
    }
  }
  // Do not charge an outage to every page. A singleton has no healthy
  // sibling, so check the same pipeline with a separate real Notion page.
  if (pages.length && failed.size === pages.length && !(pages.length === 1 && await healthyControl?.())) {
    throw new Error("No page succeeded. Retrying the batch without consuming page attempts.");
  }
  const failures = [];
  for (const page of pages) {
    const phase = failed.get(page);
    if (!phase) {
      delete state[key(page)];
      continue;
    }
    const attempt = Math.min(MAX_ATTEMPTS, Number(state[key(page)] ?? 0) + 1);
    state[key(page)] = String(attempt);
    failures.push({ id: page.id, attempt, skipped: attempt >= MAX_ATTEMPTS, phase });
  }
  const advance = failures.every((f) => f.skipped);
  if (advance) { for (const page of pages) delete state[key(page)]; }
  return { advance, failures };
}

export function fullScanDue(lastFull?: string, now = Date.now()) {
  return !lastFull || now - Date.parse(lastFull) >= 7 * 86400000;
}

export function trackSkipped(
  state: Record<string, string>,
  dataset: string,
  pages: Page[],
  failures: { id: string; skipped: boolean }[],
  scanStarted: string,
  completedFull: boolean,
) {
  const prefix = "skipped:" + dataset + ":";
  for (const page of pages) {
    const failure = failures.find((f) => f.id === page.id);
    if (failure?.skipped) state[prefix + page.id] = scanStarted;
    else if (!failure) delete state[prefix + page.id];
  }
  // Forget skipped pages that no longer exist only after a full scan.
  let count = 0;
  for (const k of Object.keys(state)) {
    if (!k.startsWith(prefix)) continue;
    if (completedFull && state[k] < scanStarted) delete state[k];
    else count++;
  }
  if (count) state["incomplete:" + dataset] = String(count);
  else delete state["incomplete:" + dataset];
}

export function scanQuery(after?: string) {
  return after
    ? {
      filter: { timestamp: "last_edited_time", last_edited_time: { on_or_after: after } },
      sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
    }
    : { sorts: [{ timestamp: "created_time", direction: "ascending" }] };
}
