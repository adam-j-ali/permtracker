import "server-only";

import { cache } from "react";

import { STALE_MS, judge, type HealthRow } from "@convex/lib/serverWatch";
import { one } from "./client";

/**
 * The server's own health report, as the status page (/status) says it.
 *
 * The server writes perm_docs['server_health'] every 10 minutes (scripts/oracle/bin/permtracker-health). Whether it
 * needs a look is the off-server watch's rule (convex/lib/serverWatch.ts `judge`: a report older than STALE_MS, or a
 * disk nearly full), read here rather than restated, so the page and the alarm can't disagree. Only the time and
 * that verdict leave this module: the report's other fields (memory, disk, backups, services) stay internal.
 */
export interface ServerReport {
  /** When the server last wrote its report, epoch ms. */
  reportedAt: number;
  /** The report is older than the watch allows: the server's own checks have stopped. */
  quiet: boolean;
  /** The watch would ask for a look: quiet, or the report flags a problem. */
  needsLook: boolean;
}

/** The report's time and verdict, or null when there's no report to read. A failed read throws. */
export const getServerReport = cache(async (): Promise<ServerReport | null> => {
  const row = await one<HealthRow>("SELECT computed_at, json FROM perm_docs WHERE key = ?", ["server_health"]);
  const reportedAt = Number(row?.computed_at);
  if (!row || !Number.isFinite(reportedAt)) return null;
  const now = Date.now();
  return { reportedAt, quiet: !(now - reportedAt <= STALE_MS), needsLook: judge(row, now) !== null };
});
