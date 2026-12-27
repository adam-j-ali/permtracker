/**
 * Case Detail Shared Utilities
 *
 * Formatters and the window status calculation
 * shared by all case detail tab components and the NextUp section.
 */
import { format, parseISO, differenceInDays } from "date-fns";

import { readerToday } from "@/lib/readerToday";
import type React from "react";

/** ISO date string -> "MMM d, yyyy" */
export function fmtISODate(d?: string | null): string {
  if (!d) return "-";
  try { return format(parseISO(d), "MMM d, yyyy"); } catch { return d; }
}

/** ISO date string -> "MMM d" */
export function fmtISOShort(d?: string | null): string {
  if (!d) return "-";
  try { return format(parseISO(d), "MMM d"); } catch { return d; }
}

/** Timestamp (number) -> "MMM d, yyyy" */
export function fmtTimestamp(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A wage on the case page: always two decimals, so cents are never dropped ("$120,000.00"). */
export function fmtCurrency(amount: number | string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount));
}

/* ------------------------------------------------------------------ */
/*  Window status calculation — shared by RecruitmentTab, ETA9089Tab, */
/*  and I140Tab to eliminate ~120 lines of duplicated logic.          */
/* ------------------------------------------------------------------ */

/** How much of a window is used, today counted: the days left are the ones after today. */
export interface WindowUse {
  used: number;
  total: number;
  left: number;
  closes: string;
}

/** A window's use with `left` days to go, or null while it hasn't opened and once it has closed. */
export function windowUse(opens: string | null | undefined, closes: string, left: number): WindowUse | null {
  if (!opens || left < 0) return null;
  const total = differenceInDays(parseISO(closes), parseISO(opens)) + 1;
  const used = total - left;
  return used > 0 ? { used, total, left, closes } : null;
}

export type WindowStatus = { chipStyle: React.CSSProperties } & (
  | { chip: "Active"; use: WindowUse }
  /** Done with: what happened, and no count. */
  | { chip: "Filed" | "Complete"; label: string }
  /** Days until it opens, or since it closed. */
  | { chip: "Upcoming" | "Expired"; days: number; label: string }
);

/**
 * Where a date window stands: ahead, open and how much of it is used, done with, or closed.
 *
 * @param startDate  ISO string, window opens
 * @param endDate    ISO string, window closes
 * @param options.filed  The window's filing is in: a "Filed" chip,
 *   whatever the dates say. A filed case's window never reads "Expired".
 * @param options.filedLabel  What was filed, under the chip ("ETA 9089 filed").
 * @param options.today  The day to count from: the reader's own unless given (DOL's, for a window filed with DOL).
 * @param options.done  What the window was for is finished, before anything was filed: a "Complete" chip.
 */
export function computeWindowStatus(
  startDate: string | undefined | null,
  endDate: string | undefined | null,
  options?: { filed?: boolean; filedLabel?: string; done?: string; today?: string },
): WindowStatus | null {
  if (!startDate || !endDate) return null;

  const start = parseISO(startDate);
  const end = parseISO(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;
  // Whole calendar days in the reader's own date: a window is open through its
  // last day, so the end date itself is still "Active", never "Expired".
  const now = parseISO(options?.today ?? readerToday());

  if (options?.filed) {
    return {
      label: options.filedLabel ?? "Filed",
      chip: "Filed",
      chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
    };
  }

  if (options?.done) {
    return {
      label: options.done,
      chip: "Complete",
      chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
    };
  }

  if (now < start) {
    return {
      days: differenceInDays(start, now),
      label: "until window opens",
      chip: "Upcoming",
      chipStyle: { background: "var(--stage-eta9089)", color: "var(--primary-foreground)" },
    };
  }

  const use = windowUse(startDate, endDate, differenceInDays(end, now));
  if (use) return { use, chip: "Active", chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" } };

  return {
    days: differenceInDays(now, end),
    label: "past expiration",
    chip: "Expired",
    chipStyle: { background: "var(--destructive)", color: "var(--destructive-foreground)" },
  };
}
