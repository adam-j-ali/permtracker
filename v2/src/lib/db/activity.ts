/**
 * Reads for the decision-activity surface, over `daily_decisions`.
 *
 * TWO SOURCES, BOTH OURS:
 *
 *   dol-disclosure  from the history table's first decision (FY2008, October
 *                   2007) through the last published quarter. Derived from
 *                   both case tables by DOL's decision date
 *                   (scripts/build_daily_decisions.py); the page reads its
 *                   span from the rows, never from this comment.
 *   sweep-observed  daily. Our own sweep's record of when each case's
 *                   status changed (perm_case_events).
 *
 * Each is read by source NAME, which keeps any other source out of the page;
 * `getDailyDecisions` in publicData.ts defends the same boundary.
 *
 * THE TWO SERIES ARE NOT SPLICED. Between the end of the quarterly file and
 * the first sweep-observed day there is no record at all. Joining them into
 * one line would draw a slope across weeks nobody measured, so they are
 * returned as separate series and the page draws them apart. Derivations are
 * in src/lib/activityStats.ts, outside the server-only boundary.
 */
import "server-only";

import { cache } from "react";

import type { ActivityDay } from "@/lib/activityStats";

import { rows } from "./client";

/** Our two first-party sources, oldest first. Never the rival's. */
export const FIRST_PARTY_SOURCES = ["dol-disclosure", "sweep-observed"] as const;
export type ActivitySource = (typeof FIRST_PARTY_SOURCES)[number];

export interface ActivitySeries {
  source: ActivitySource;
  days: ActivityDay[];
}

/**
 * Every first-party day, grouped by source, each ascending by date. Read once per render: the PERM board's period
 * bars, its today section and its decisions section all read it.
 */
export const getActivitySeries = cache(async (): Promise<ActivitySeries[]> => {
  const r = await rows<Record<string, unknown>>(
    `SELECT source, date, total, certified, denied, withdrawn
       FROM daily_decisions WHERE source IN (?, ?) ORDER BY date`,
    [...FIRST_PARTY_SOURCES],
  );
  return FIRST_PARTY_SOURCES.map((source) => ({
    source,
    days: r
      .filter((x) => String(x.source) === source)
      .map((x) => ({
        date: String(x.date),
        total: Number(x.total ?? 0),
        certified: Number(x.certified ?? 0),
        denied: Number(x.denied ?? 0),
        withdrawn: Number(x.withdrawn ?? 0),
      })),
  })).filter((s) => s.days.length > 0);
});
