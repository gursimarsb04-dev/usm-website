// Per-page attempts survive cron invocations in automation_state. A transport
// failure for the entire ingest request must never consume a page attempt.
const MAX_ATTEMPTS = 3;
type Page = { id: string; last_edited_time: string };

export async function syncBatch<T extends Page, I>(
  pages: T[],
  state: Record<string, string>,
  build: (page: T) => Promise<I>,
  ingest: (items: I[]) => Promise<{ ok: boolean }[]>,
) {
  const pending: { page: T; item: I }[] = [];
  const failures: { id: string; attempt: number; skipped: boolean; phase: string }[] = [];
  const key = (p: T) => "attempt:" + p.id;
  function failed(page: T, phase: string) {
    const attempt = Number(state[key(page)] ?? 0) + 1;
    state[key(page)] = String(attempt);
    failures.push({ id: page.id, attempt, skipped: attempt >= MAX_ATTEMPTS, phase });
  }
  for (const page of pages) {
    if (Number(state[key(page)]) >= MAX_ATTEMPTS) {
      failures.push({ id: page.id, attempt: MAX_ATTEMPTS, skipped: true, phase: "previous failure" });
      continue;
    }
    try {
      pending.push({ page, item: await build(page) });
    } catch {
      failed(page, "Notion read or mirror upsert");
    }
  }
  if (pending.length) {
    const results = await ingest(pending.map((p) => p.item));
    if (results.length !== pending.length) throw new Error("Incomplete batch response from ingest");
    for (const [i, { page }] of pending.entries()) {
      if (results[i]?.ok) delete state[key(page)];
      else failed(page, "chunk ingest");
    }
  }
  const advance = failures.every((f) => f.skipped);
  if (advance) { for (const page of pages) delete state[key(page)]; }
  return { advance, failures };
}

export function scanQuery(after?: string) {
  return after
    ? {
      filter: { timestamp: "last_edited_time", last_edited_time: { on_or_after: after } },
      sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
    }
    : { sorts: [{ timestamp: "created_time", direction: "ascending" }] };
}
