/**
 * The names of the kinds of premium processing people report on an I-140, as the I-140 page's figures label them.
 * The figures themselves are the hourly build's (scripts/lib_reported_summary.py `i140_figures`), over the decisions of
 * the last 6 months, so no page works them out again.
 */

import { formatInt, formatShare } from "@/lib/format";
import type { I140Summary } from "@/lib/reportedSummary";

export type Premium = "with filing" | "after filing" | "yes" | "none" | "not given";

export const PREMIUM_LABELS: Record<Premium, string> = {
  "with filing": "Premium from filing",
  "after filing": "Premium added later",
  yes: "Premium, when not said",
  none: "No premium",
  "not given": "Premium not said",
};

/**
 * How many got an evidence request, over the decided petitions whose report says either way: fewer than the group's
 * decided, so their number is said with the share. Null while too few said.
 */
export function evidenceShare(f: Pick<I140Summary, "rfeShare" | "rfeOf" | "decided">, got = "got an RFE or a NOID"): string | null {
  if (f.rfeShare === null) return null;
  const who = f.rfeOf && f.rfeOf !== f.decided ? ` of the ${formatInt(f.rfeOf)} who said either way` : "";
  return `${formatShare(f.rfeShare)}${who} ${got}`;
}
