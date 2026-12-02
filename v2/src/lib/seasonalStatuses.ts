/**
 * DOL's final statuses for the H-2A, H-2B and CW-1 forms: a filing in one of them has left DOL's line. A plain module,
 * so the seasonal board's rules (src/lib/seasonalBoard.ts) and the unit project read the one set the reader
 * (src/lib/db/seasonalCases.ts, which re-exports it) is built on.
 *
 * Must stay identical to PROGRAMS["seasonal"]["final"] in scripts/ingest_pwd_status_direct.py; the reader's test pins
 * the two together.
 */
export const SEASONAL_FINAL_STATUSES: ReadonlySet<string> = new Set([
  "FULL CERTIFICATION",
  "FULL CERTIFICATION - EXPIRED",
  "FULL CERTIFICATION - WITHDRAWN",
  "FULL CERTIFICATION - REVOKED",
  "PARTIAL CERTIFICATION",
  "PARTIAL CERTIFICATION - EXPIRED",
  "PARTIAL CERTIFICATION - WITHDRAWN",
  "DENIED",
  "WITHDRAWN",
  "DETERMINATION ISSUED",
  "REDETERMINATION AFFIRMED",
  "REDETERMINATION MODIFIED",
  "RETURNED UNPROCESSED",
  "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
  "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION",
  "BALCA OVERTURNED",
  "BALCA AFFIRMED",
  "BALCA DISMISSED",
  // An H-2A job order's own decision (JO-A-300).
  "APPROVED",
  // A closed H-2A job order: filed 2022 to 2024, its work period over.
  "ARCHIVED",
  // A rejection: every NOR case DOL's H-2B and CW-1 files hold (547 of 547,
  // filed Oct 2024 to May 2026) reads "DETERMINATION ISSUED - REJECTED".
  "NOR ISSUED",
]);
