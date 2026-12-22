/**
 * How many cases one bulk call may carry. A call that touches too many passes Convex's limits for one transaction and
 * leaves work undone behind an answer that says it's done: a delete of 300 already missed some of a case's links
 * (convex/__tests__/largeAccount.test.ts measures both sizes under those limits).
 */
export const BULK_DELETE_BATCH = 100;
export const BULK_CHANGE_BATCH = 250;

/** What every bulk change answers with (convex/cases.ts), added up across its calls. */
export interface BulkAnswer {
  successCount: number;
  failedCount: number;
  unchangedCount?: number;
  errors?: string[];
}

/**
 * Run a bulk change over any number of cases, a batch at a time, and add the answers up. A first call that fails throws,
 * as one call does; a later one stops there and counts the cases not reached as failed, since the earlier ones are done.
 */
export async function inBatches<I, R extends BulkAnswer>(ids: readonly I[], size: number, run: (batch: I[]) => Promise<R>): Promise<BulkAnswer & { answers: R[] }> {
  const answers: R[] = [];
  let missed = 0;
  let why: string[] = [];
  for (let at = 0; at < ids.length || at === 0; at += size) {
    try {
      answers.push(await run(ids.slice(at, at + size)));
    } catch (error) {
      if (answers.length === 0) throw error;
      missed = ids.length - at;
      why = [error instanceof Error ? error.message : String(error)];
      break;
    }
  }
  const sum = (pick: (r: R) => number | undefined) => answers.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const errors = [...answers.flatMap((r) => r.errors ?? []), ...why];
  return {
    answers,
    successCount: sum((r) => r.successCount),
    failedCount: sum((r) => r.failedCount) + missed,
    unchangedCount: sum((r) => r.unchangedCount),
    ...(errors.length > 0 ? { errors } : {}),
  };
}
