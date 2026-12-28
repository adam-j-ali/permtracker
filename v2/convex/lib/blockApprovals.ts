/**
 * A receipt block's approvals by day, in words. The server posts the last days' counts with each load
 * (scripts/block_update.py), and the block page reads the same counts (getBlockApprovalDays), so every surface says them
 * with this one sentence. A case counts once, on the day it moved into approved.
 */
import { formatInt } from "./format";
import { dayFromNumber, dayNumber } from "./time";

/** One day's approvals: the day ("YYYY-MM-DD") and how many. Days with none may be left out. */
export type ApprovalDay = readonly [string, number];

/** The days a block's approvals are counted over, the newest being the data's own day. */
export const APPROVAL_DAYS = 7;

const label = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

/** A block's stored counts by day: newest first, running back from `asOf`, every form together and form by form. */
export interface StoredApprovals {
  asOf: string;
  days?: number[];
  formDays?: Record<string, number[]>;
}

/** The day `back` days before `asOf`: the day of a stored or posted count at that place. */
export const approvalDay = (asOf: string, back: number): string => dayFromNumber(dayNumber(asOf) - back);

/** The stored days for a follow: its form's, or every form's; null when the load sent none for it. */
export function approvalDaysFor(snap: StoredApprovals, form: string | undefined): ApprovalDay[] | null {
  const counts = form ? snap.formDays?.[form] : snap.days;
  return counts ? counts.map((n, back) => [approvalDay(snap.asOf, back), n] as const) : null;
}

/** The counts of the APPROVAL_DAYS ending on `asOf`, by day. */
function inWindow(days: readonly ApprovalDay[], asOf: string): Map<string, number> {
  const from = dayFromNumber(dayNumber(asOf) - (APPROVAL_DAYS - 1));
  return new Map(days.filter(([day]) => day >= from && day <= asOf));
}

/** The window's approvals added up: the count beside a share in the block emails. */
export function approvedInDays(days: readonly ApprovalDay[], asOf: string): number {
  return [...inWindow(days, asOf).values()].reduce((a, n) => a + n, 0);
}

/**
 * "Approved so far: 0 today, 2 yesterday, 16 on Thu, Dec 24." Today, yesterday, and the newest earlier day with any:
 * "so far" for them all, since a day's count grows as more of the block's cases are read again.
 * `asOf` is the day the counts run through and `today` the Eastern day now: a day the counts don't reach yet is left
 * out, never read as none. All zero: "None approved so far in the last 7 days." Null when the counts are too old to say
 * anything about the last days. A page drawn ahead of its reader has no "today" (null): every day is named by its date.
 */
export function approvalDaysLine(days: readonly ApprovalDay[], asOf: string, today: string | null): string | null {
  const newest = today ?? asOf;
  const before = dayFromNumber(dayNumber(newest) - 1);
  const counts = inWindow(days, asOf);
  const any = [...counts.values()].some((n) => n > 0);
  if (!any) {
    if (asOf < before) return null;
    return today ? `None approved so far in the last ${APPROVAL_DAYS} days.` : `None approved so far in the ${APPROVAL_DAYS} days to ${label(asOf)}.`;
  }
  const parts: string[] = [];
  if (asOf >= newest) parts.push(`${formatInt(counts.get(newest) ?? 0)} ${today ? "today" : `on ${label(newest)}`}`);
  if (asOf >= before) parts.push(`${formatInt(counts.get(before) ?? 0)} ${today ? "yesterday" : `on ${label(before)}`}`);
  const earlier = [...counts].filter(([day, n]) => day < before && n > 0).sort(([a], [b]) => (a < b ? 1 : -1))[0];
  if (earlier) parts.push(`${formatInt(earlier[1])} on ${label(earlier[0])}`);
  return parts.length ? `Approved so far: ${parts.join(", ")}.` : null;
}
