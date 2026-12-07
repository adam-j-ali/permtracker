/**
 * Every update DOL made to its processing-times page, one row per DOL date, newest first: where its queues stood and
 * its analyst review average, and where the reading came from (our own, or the Internet Archive's copy of DOL's page
 * before Aug 20 2026, src/lib/dolArchive.ts). The /perm-queue table "Every DOL update" draws these.
 */
import { analystReviewAverage, analystReviewQueue, analystReviewWindows } from "@convex/lib/dolProcessingTimes";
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
