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

export interface WindowStatus {
  /** Days left, until opening, or past the end; null once the window is done with (filed, begun). */
  days: number | null;
  label: string;
  pct: number;
  chip: "Filed" | "Complete" | "Upcoming" | "Active" | "Expired";
  chipStyle: React.CSSProperties;
}

/**
 * Compute how far through a date window we are.
 *
 * @param startDate  ISO string, window opens
 * @param endDate    ISO string, window closes
 * @param options.filed  The window's filing is in: a "Filed" chip at 100%,
 *   whatever the dates say. A filed case's window never reads "Expired".
 * @param options.filedLabel  What was filed, under the chip ("ETA 9089 filed").
 * @param options.today  The day to count from: the reader's own unless given (DOL's, for a window filed with DOL).
 * @param options.done  What the window was for is finished, before anything was filed: a "Complete" chip at 100%.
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
  const total = differenceInDays(end, start);

  if (options?.filed) {
    return {
      days: null,
      label: options.filedLabel ?? "Filed",
      pct: 100,
      chip: "Filed",
      chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
    };
  }

  if (options?.done) {
    return {
      days: null,
      label: options.done,
      pct: 100,
      chip: "Complete",
      chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
    };
  }

  if (now < start) {
    return {
      days: differenceInDays(start, now),
      label: "until window opens",
      pct: 0,
      chip: "Upcoming",
      chipStyle: { background: "var(--stage-eta9089)", color: "var(--primary-foreground)" },
    };
  }

  if (now <= end) {
    const remaining = differenceInDays(end, now);
    const elapsed = differenceInDays(now, start);
    return {
      days: remaining === 0 ? null : remaining,
      label: remaining === 0 ? "Today is the last day of this window" : "remaining in window",
      pct: total > 0 ? Math.min(100, Math.max(0, (elapsed / total) * 100)) : 0,
      chip: "Active",
      chipStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
    };
  }

  return {
    days: differenceInDays(now, end),
    label: "past expiration",
    pct: 100,
    chip: "Expired",
    chipStyle: { background: "var(--destructive)", color: "var(--destructive-foreground)" },
  };
}
