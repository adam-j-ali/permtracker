/**
 * Every update DOL made to its processing-times page, one row per DOL date, newest first: where its queues stood and
 * its analyst review average, and where the reading came from (our own, or the Internet Archive's copy of DOL's page
 * before Aug 20 2026, src/lib/dolArchive.ts). The /perm-queue table "Every DOL update" draws these.
 */
import { analystReviewAverage, analystReviewQueue, analystReviewWindows, DOL_PROCESSING_TIMES_URL } from "@convex/lib/dolProcessingTimes";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";

export interface DolUpdateRow {
  asOf: string;
  /** The filing month analyst review was working, or null where DOL printed none (it stopped on Oct 31 2026). */
  analystMonth: string | null;
  auditMonth: string | null;
  averageDays: number | null;
  /** The month the average covers (the older layout), or DOL's window ("Last 30 Days", from Oct 31 2026). */
  averageMonth: string | null;
  averageWindow: string | null;
  /** The Archive's copy this reading came from; null for a reading of our own. */
  archivedFrom: string | null;
}

export function dolUpdateRows(history: readonly ProcessingTimesSnapshot[]): DolUpdateRow[] {
  const seen = new Set<string>();
  return [...history]
    .sort((a, b) => b.permAsOf.localeCompare(a.permAsOf))
    .filter((s) => (seen.has(s.permAsOf) ? false : (seen.add(s.permAsOf), true)))
    .map((s) => {
      const windowed = analystReviewWindows(s.permAverageDays)[0];
      const monthly = windowed ? undefined : analystReviewAverage(s.permAverageDays);
      return {
        asOf: s.permAsOf,
        analystMonth: analystReviewQueue(s.permQueues)?.priorityDate ?? null,
        auditMonth: s.permQueues.find((q) => /audit review/i.test(q.queue))?.priorityDate ?? null,
        averageDays: windowed ? windowed.calendarDays : (monthly?.calendarDays ?? null),
        averageMonth: monthly?.month ?? null,
        averageWindow: windowed?.period ?? null,
        archivedFrom: typeof s.archivedFrom === "string" ? s.archivedFrom : null,
      };
    });
}

/**
 * The queue line on /perm-queue: every update that printed a filing month, and the first update after the last of them.
 * It takes every update held, never the newest few: DOL stopped printing the month on Oct 31 2026, so a fixed number of
 * the newest updates holds fewer months each week and in time none.
 */
export function printedMonths(updates: readonly DolUpdateRow[]): { points: { asOf: string; frontierMonth: string }[]; stoppedOn: string | null } {
  const points = updates.flatMap((u) => (u.analystMonth ? [{ asOf: u.asOf, frontierMonth: u.analystMonth }] : []));
  const last = points.reduce((a, p) => (p.asOf > a ? p.asOf : a), "");
  const after = updates.map((u) => u.asOf).filter((day) => last !== "" && day > last).sort();
  return { points, stoppedOn: after[0] ?? null };
}

/** A row as it travels to the browser: its values in order, so the page doesn't carry seven names for each of 90 rows. */
export type PackedDolRow = readonly [string, string | null, string | null, number | null, string | null, string | null, string | null];

const ARCHIVE = "https://web.archive.org/web/";

/** An Archive copy of DOL's page travels as its stamp alone; any other address travels whole. */
export function packDolRows(rows: readonly DolUpdateRow[]): PackedDolRow[] {
  return rows.map((r) => {
    const stamp = r.archivedFrom?.match(/^https:\/\/web\.archive\.org\/web\/(\d{14})\//)?.[1];
    const whole = stamp && r.archivedFrom === `${ARCHIVE}${stamp}/${DOL_PROCESSING_TIMES_URL}`;
    return [r.asOf, r.analystMonth, r.auditMonth, r.averageDays, r.averageMonth, r.averageWindow, whole ? stamp : r.archivedFrom];
  });
}

export function unpackDolRows(rows: readonly PackedDolRow[]): DolUpdateRow[] {
  return rows.map(([asOf, analystMonth, auditMonth, averageDays, averageMonth, averageWindow, from]) => ({
    asOf,
    analystMonth,
    auditMonth,
    averageDays,
    averageMonth,
    averageWindow,
    archivedFrom: from && /^\d{14}$/.test(from) ? `${ARCHIVE}${from}/${DOL_PROCESSING_TIMES_URL}` : from,
  }));
}
