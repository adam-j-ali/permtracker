import { isFinalDolStatus } from "@convex/lib/dolFinal";
import { programOf } from "./flagCaseNumber";
import { parseCaseNumber } from "./permCaseNumber";

/** One case somebody tracks: an alert's, or a case saved in the app. */
export interface TrackedCase {
  email: string;
  caseNumber: string | null;
  /** The last DOL status held for it, or null when none has been seen. */
  status: string | null;
  source: "alert" | "saved case";
}

export interface SoonCase extends TrackedCase {
  caseNumber: string;
  /** The filing day read from the case number (ISO). */
  filed: string;
}

/**
 * The tracked PERM cases likely to be decided soon: still waiting by the last status held, filed in the month DOL is
 * deciding ("YYYY-MM") or earlier, oldest filing day first. A case with no status held isn't known to be waiting.
 * One person's case is listed once, by whichever row comes first.
 */
export function likelySoon(rows: readonly TrackedCase[], dolMonth: string): SoonCase[] {
  const soon = new Map<string, SoonCase>();
  for (const r of rows) {
    if (!r.caseNumber || !r.status || isFinalDolStatus(r.status) || programOf(r.caseNumber) !== "perm") continue;
    const read = parseCaseNumber(r.caseNumber);
    if (!read || read.filingMonth > dolMonth) continue;
    const key = `${r.email.toLowerCase()} ${read.caseNumber.toUpperCase()}`;
    if (!soon.has(key)) soon.set(key, { ...r, caseNumber: read.caseNumber, filed: read.filingDate });
  }
  return [...soon.values()].sort((a, b) => a.filed.localeCompare(b.filed) || a.caseNumber.localeCompare(b.caseNumber));
}
