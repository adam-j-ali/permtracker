import "server-only";

import { cache } from "react";

import { latestPostDate } from "@/lib/content";
import { easternDay } from "@convex/lib/time";
import type { DateSources } from "@/lib/pageDates";

import { one, rows } from "./client";
import { getFreshness } from "./publicData";
import type { LiveTimes } from "@/lib/live";

import { getCheckTimes, getSweepCoverage } from "./sweepCoverage";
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
async function safely<T = string>(source: string, read: () => Promise<T | null>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    return softFail<T | null>(`dateSources.${source}`, null)(error);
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
async function uscisSample(): Promise<{ day: string; at: number | null } | null> {
  const r = await one<{ d: string | null; at: number | string | null }>(
    "SELECT json_extract(json, '$.as_of') AS d, json_extract(json, '$.loaded_at') AS at FROM perm_docs WHERE key = 'uscis_sample'",
  );
  return r?.d ? { day: String(r.d), at: stamp(r.at) } : null;
}

const stamp = (at: number | string | null | undefined): number | null => (Number(at) > 0 ? Number(at) : null);

/** When DOL's other three programs were last asked, from the newest runs alone: about 30 are recorded a day. */
async function programsReadAt(): Promise<Pick<LiveTimes, "pwd" | "lca" | "seasonal">> {
  const got = await rows<{ program: string; at: number | string | null }>(
    "SELECT program, MAX(finished_at) AS at FROM sweep_runs WHERE id > (SELECT MAX(id) FROM sweep_runs) - 60 AND program IN ('pwd', 'lca', 'seasonal') GROUP BY program",
  );
  return Object.fromEntries(got.map((r) => [r.program, stamp(r.at)]));
}

/** The Eastern day people's reported timelines were last summed: the summary's own integer stamp, no JSON parsed. */
async function reportedAt(): Promise<number | null> {
  try {
    const r = await one<{ at: number | string | null }>("SELECT built_at AS at FROM reported_summary WHERE key = 'all'");
    return stamp(r?.at);
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
}

export const getDateSources = cache(async (): Promise<DateSources> => {
  const [dol, sweep, corpus, bulletin, consular, nvc, refusals, sample, reported, wageCases, checks, programs] = await Promise.all([
    safely("dol", dolAsOf),
    safely("sweep", async () => (await getSweepCoverage())?.finishedOn ?? null),
    safely("corpus", async () => (await getFreshness())["perm-cases"]?.asOf ?? null),
    safely("bulletin", bulletinDay),
    safely("consular", async () => (await getFreshness())["iv-scheduling"]?.asOf ?? null),
    safely("nvc", async () => (await getFreshness())["nvc-timeframes"]?.asOf ?? null),
    safely("refusals", refusalsDay),
    safely("uscisSample", uscisSample),
    safely("reported", reportedAt),
    safely("wageCases", async () => (await getFreshness())["whd-cases"]?.asOf ?? null),
    safely("checks", getCheckTimes),
    safely("programs", programsReadAt),
  ]);
  return {
    dol, sweep, corpus, bulletin, consular, nvc, refusals, wageCases,
    uscisSample: sample?.day ?? null,
    reported: reported === null ? null : easternDay(reported),
    posts: postsDay(),
    readAt: { perm: checks?.newest ?? null, uscis: sample?.at ?? null, reported, ...programs },
  };
});
