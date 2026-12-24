import "server-only";

import { cache } from "react";

import { latestPostDate } from "@/lib/content";
import { easternDay } from "@convex/lib/time";
import type { DateSources } from "@/lib/pageDates";

import { one } from "./client";
import { getFreshness } from "./publicData";
import { getSweepCoverage } from "./sweepCoverage";
import { softFail } from "@/lib/softRead";

/**
 * The days a page's figures last moved, for `pageDate` (src/lib/pageDates.ts).
 *
 * Read once per render by the public layout, which hands them to the
 * breadcrumb bar, and by the sitemap, so the "Updated" line and the lastmod
 * come from the same values. Each is a point read or a per-request cached one
 * the pages already make; a read that fails leaves its source out, and the
 * page is then dated by its code alone.
 *
 * The H-1B rankings' date isn't here: its doc is 138 KB, read only by the two
 * pages that use it, which date themselves.
 */

/** DOL's own as-of stamp, from the indexed column rather than the snapshot's JSON. */
async function dolAsOf(): Promise<string | null> {
  const r = await one<{ d: string | null }>(
    "SELECT perm_as_of AS d FROM processing_times ORDER BY perm_as_of DESC LIMIT 1",
  );
  return r?.d ? String(r.d) : null;
}

/** The Eastern day this site first held the newest bulletin (bulletin_first_seen, written once per month by the ingest). */
export async function bulletinDay(): Promise<string | null> {
  const r = await one<{ t: number | string | null }>(
    "SELECT first_seen_at AS t FROM bulletin_first_seen ORDER BY bulletin_month DESC LIMIT 1",
  );
  return r?.t ? easternDay(Number(r.t)) : null;
}

function postsDay(): string | null {
  try {
    return latestPostDate();
  } catch {
    return null;
  }
}

/**
 * A read that fails, however it fails, leaves its source out, and is recorded under its source's name: every public
 * page reads these, so one that threw would take the whole site's pages with it.
 */
async function safely(source: string, read: () => Promise<string | null>): Promise<string | null> {
  try {
    return await read();
  } catch (error) {
    return softFail<string | null>(`dateSources.${source}`, null)(error);
  }
}

/** The Eastern day State's refusals-by-ground table last changed here, from its load's summary doc (a point read). */
async function refusalsDay(): Promise<string | null> {
  const r = await one<{ d: string | null }>(
    "SELECT json_extract(json, '$.changedOn') AS d FROM perm_docs WHERE key = 'visa_refusals_summary'",
  );
  return r?.d ? String(r.d) : null;
}

/**
 * The day the USCIS sample's newest load is for, from the load's own small document (a point read). Every page render
 * asks it: the 4.5 MB blocks document holds the same day, but SQLite parses it whole for one field (19 ms against
 * 5 ms, 716 times an hour; the server's readings, Nov 30 2026). The load writes both with the same day.
 */
async function uscisSampleDay(): Promise<string | null> {
  const r = await one<{ d: string | null }>("SELECT json_extract(json, '$.as_of') AS d FROM perm_docs WHERE key = 'uscis_sample'");
  return r?.d ? String(r.d) : null;
}

/** The Eastern day people's reported timelines were last summed: the summary's own integer stamp, no JSON parsed. */
async function reportedDay(): Promise<string | null> {
  try {
    const r = await one<{ at: number | string | null }>("SELECT built_at AS at FROM reported_summary WHERE key = 'all'");
    const ms = Number(r?.at);
    return Number.isFinite(ms) && ms > 0 ? easternDay(ms) : null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}

export const getDateSources = cache(async (): Promise<DateSources> => {
  const [dol, sweep, corpus, bulletin, consular, nvc, refusals, uscisSample, reported, wageCases] = await Promise.all([
    safely("dol", dolAsOf),
    safely("sweep", async () => (await getSweepCoverage())?.finishedOn ?? null),
    safely("corpus", async () => (await getFreshness())["perm-cases"]?.asOf ?? null),
    safely("bulletin", bulletinDay),
    safely("consular", async () => (await getFreshness())["iv-scheduling"]?.asOf ?? null),
    safely("nvc", async () => (await getFreshness())["nvc-timeframes"]?.asOf ?? null),
    safely("refusals", refusalsDay),
    safely("uscisSample", uscisSampleDay),
    safely("reported", reportedDay),
    safely("wageCases", async () => (await getFreshness())["whd-cases"]?.asOf ?? null),
  ]);
  return { dol, sweep, corpus, bulletin, consular, nvc, refusals, uscisSample, reported, wageCases, posts: postsDay() };
});
