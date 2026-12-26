import { longDate } from "@convex/lib/months";

import { formatInt } from "@/lib/format";

/**
 * The PERM cases an employer has filed since each of its layoff notices, as the layoff notice job counts them
 * (scripts/ingest_warn.py, `write_filed_since`). Per employer page slug, by the notice's day as stored: the day
 * counted from and the number received on or after it. An employer with no page, or no notice matched, has no entry.
 */
export interface WarnFiled {
  /** The newest day the case data ran to when it was counted. */
  through: string;
  filed: Record<string, Record<string, [from: string, n: number]>>;
}

export const FILED_CAVEAT =
  "Filing for a green card and cutting jobs can happen at the same employer for different roles, so this shows timing, never a reason.";

export function filedLine([from, n]: [string, number]): string {
  const day = longDate(from) ?? from;
  return n > 0 ? `PERM cases filed since ${day}: ${formatInt(n)}.` : `PERM cases filed: none since ${day}.`;
}

export const filedThroughLine = (through: string) => `The count runs to ${longDate(through) ?? through}.`;
