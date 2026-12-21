/**
 * DOL's PERM statuses that end a case. Byte-identical to `FINAL_STATUSES` in scripts/ingest_case_status_direct.py,
 * pinned by a parity test that reads the Python (src/lib/db/caseDiscovery.test.ts). Two writers deciding `is_final`
 * differently is a flip-flop, not redundancy. Lives here so Convex and the app read one list.
 */
export const FINAL_STATUSES: ReadonlySet<string> = new Set([
  "CERTIFIED",
  "CERTIFIED - EXPIRED",
  "DENIED",
  "WITHDRAWN",
  "CERTIFIED-EXPIRED",
  "DENIED - BALCA DISMISSED",
  "DENIED - BALCA AFFIRMED",
]);

/** Whether a PERM status DOL prints ends the case. */
export function isFinalDolStatus(status: string | null | undefined): boolean {
  return typeof status === "string" && FINAL_STATUSES.has(status.trim().toUpperCase());
}
