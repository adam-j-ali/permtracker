/**
 * Reading the RFI clock from the nightly backtest's doc
 * (perm_docs['estimator_backtest'].rfiClock, scripts/backtest_queue.py).
 * Plain module so the unit project tests it; the reader is
 * src/lib/db/rfiClock.ts.
 */

import type { RfiClock } from "@/lib/perm";
import { finiteOrNull } from "@convex/lib/readValues";

type Num = number | null | undefined;

export function parseRfiClock(json: string | null): RfiClock | null {
  if (!json) return null;
  try {
    const c = (JSON.parse(json) as { rfiClock?: Record<string, unknown> }).rfiClock;
    if (!c) return null;
    const lv = (c.leaveDays ?? {}) as Record<string, Num>;
    const af = (c.afterLeaveDays ?? {}) as Record<string, Num>;
    const leaveP50 = finiteOrNull(lv.p50);
    const afterP50 = finiteOrNull(af.p50);
    const slow = finiteOrNull(c.slowEndDays as Num);
    const from = typeof c.watchedFrom === "string" ? c.watchedFrom : null;
    if (leaveP50 === null || afterP50 === null || slow === null || !from) return null;
    const t = c.test as RfiClock["test"] | undefined;
    return {
      leaveDays: { p25: finiteOrNull(lv.p25), p50: leaveP50, p75: finiteOrNull(lv.p75) },
      afterLeaveDays: { p25: finiteOrNull(af.p25), p50: afterP50, p75: finiteOrNull(af.p75), p90: finiteOrNull(af.p90) },
      slowEndDays: slow,
      slowEndFrom: c.slowEndFrom === "measured" ? "measured" : "an immigration attorney's estimate",
      watched: finiteOrNull(c.watched as Num) ?? 0,
      afterLeaveWatched: finiteOrNull(c.afterLeaveWatched as Num),
      watchedFrom: from,
      test: t && typeof t.judged === "number" ? t : null,
    };
  } catch {
    return null;
  }
}
