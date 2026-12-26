import "server-only";

import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { rows } from "./client";
import type { EmployerMatch } from "./employerSlugs";

/** A link not checked and working for this long isn't shown (scripts/ingest_careers_links.py checks weekly). */
export const SHOWN_FOR_DAYS = 14;

/** The employer's careers page and the day it was last checked and working, or null. A failed read throws. */
export async function careersLink(match: Pick<EmployerMatch, "where" | "args">, today: string): Promise<{ url: string; seenDay: string } | null> {
  const [got] = await rows<{ url: string; seen_day: string }>(
    `SELECT url, seen_day FROM careers_links WHERE (${match.where}) AND gone_day IS NULL AND seen_day >= ? ORDER BY seen_day DESC, url LIMIT 1`,
    [...match.args, dayFromNumber(dayNumber(today) - SHOWN_FOR_DAYS)],
  );
  return got && String(got.url).startsWith("https://") ? { url: String(got.url), seenDay: String(got.seen_day) } : null;
}
