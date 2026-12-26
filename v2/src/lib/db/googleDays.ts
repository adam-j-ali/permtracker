import "server-only";

import { rows } from "./client";

/** One day of Google searches that showed or opened this site, from Search Console (about two days behind). */
export interface GoogleDay {
  day: string;
  clicks: number;
  shown: number;
}

/** The newest `days` days Search Console has given us, oldest first, for the admin's Analytics tab (scripts/gsc_pull.py adds them up). */
export async function getGoogleDays(days = 100): Promise<GoogleDay[]> {
  const found = await rows<{ day: string; clicks: number | string; shown: number | string }>(
    "SELECT day, clicks, impressions AS shown FROM gsc_days ORDER BY day DESC LIMIT ?",
    [days],
  );
  return found.reverse().map((d) => ({ day: d.day, clicks: Number(d.clicks), shown: Number(d.shown) }));
}
