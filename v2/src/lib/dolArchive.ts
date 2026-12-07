/**
 * DOL's processing-times page as the Internet Archive kept it, for the readings before this site kept its own (Aug 20
 * 2026): DOL overwrites the page at each update, so the Archive's copies are the only record of the earlier ones. Each
 * reading cites the capture it came from (`archivedFrom`), one a person can open. Read by
 * scripts/backfill_processing_times_archive.mts, which stores what this keeps beside the live ingest's readings and
 * never over one. No imports at run time, so that script runs it under plain Node.
 */
import type { DolProcessingTimesSnapshot } from "@convex/lib/dolProcessingTimes";

export const DOL_PAGE = "https://flag.dol.gov/processingtimes";

/** The capture as a person sees it in the Archive. */
export function captureUrl(ts: string): string {
  return `https://web.archive.org/web/${ts}/${DOL_PAGE}`;
}

/** The capture's original bytes, without the Archive's banner (its `id_` form). */
export function rawCaptureUrl(ts: string): string {
  return `https://web.archive.org/web/${ts}id_/${DOL_PAGE}`;
}

/** A capture's time ("20240601000000", UTC) in milliseconds. */
export function captureTime(ts: string): number {
  const [y, mo, d, h, mi, s] = [0, 4, 6, 8, 10, 12].map((i, k) => Number(ts.slice(i, k === 0 ? 4 : i + 2)));
  return Date.UTC(y!, mo! - 1, d!, h || 0, mi || 0, s || 0);
}

/**
 * The most days a DOL date may sit before the capture that showed it. DOL updates about monthly and the Archive's copies
 * can be months apart, but a date a year before its copy is DOL's January year slip: it printed "1/05/2025" in January
 * 2026 (the Archive's copy of Jan 7 2026) and corrected it the next week.
 */
export const MAX_CAPTURE_LAG_DAYS = 300;

export interface ArchivedReading {
  permAsOf: string;
  /** "" when the reading has no wage date (processing_time_readings keys on it). */
  pwdAsOf: string;
  json: string;
  capturedAt: number;
}

/**
 * One reading per pair of DOL dates (PERM, wage), from the first capture that showed it, in time order; nothing from
 * `ownFrom` (the first DOL date the live ingest kept) on, so the Archive never stands in for a reading of our own.
 */
export function archivedReadings(
  parsed: readonly { ts: string; snap: DolProcessingTimesSnapshot }[],
  ownFrom: string | null,
): ArchivedReading[] {
  const seen = new Set<string>();
  const out: ArchivedReading[] = [];
  for (const { ts, snap } of [...parsed].sort((a, b) => a.ts.localeCompare(b.ts))) {
    if (ownFrom && snap.permAsOf >= ownFrom) continue;
    const lag = (captureTime(ts) - Date.parse(`${snap.permAsOf}T00:00:00Z`)) / 86_400_000;
    if (!(lag >= -2 && lag <= MAX_CAPTURE_LAG_DAYS)) continue;
    const key = `${snap.permAsOf}|${snap.pwdAsOf ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      permAsOf: snap.permAsOf,
      pwdAsOf: snap.pwdAsOf ?? "",
      json: JSON.stringify({ ...snap, archivedFrom: captureUrl(ts) }),
      capturedAt: captureTime(ts),
    });
  }
  return out;
}
