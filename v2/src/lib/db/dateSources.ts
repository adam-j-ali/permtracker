import "server-only";

import { cache } from "react";

import { latestPostDate } from "@/lib/content";
import { STATE_PAGE_DATASETS } from "@/lib/immigrationStates";
import { easternDay } from "@convex/lib/time";
import type { DateSources } from "@/lib/pageDates";

import { one } from "./client";
import { getFreshness } from "./publicData";
import type { LiveTimes } from "@/lib/live";

import { getCheckTimes, getSweepCoverage } from "./sweepCoverage";
import { softFail } from "@/lib/softRead";

/**
 * The days a page's figures last moved, for `pageDate` (src/lib/pageDates.ts).
 *
 * Read once per render by the public layout, which hands them to the
 * breadcrumb bar, and by the sitemap, so the "Updated" line and the lastmod
 * come from the same values. The point reads go as one statement (OWN_READS),
 * the rest are per-request cached ones the pages already make; a read that
 * fails leaves its source out, and the page is then dated by its code alone.
 *
 * The H-1B rankings' date isn't here: its doc is 138 KB, read only by the two
 * pages that use it, which date themselves.
 */

/** When this site first held the newest bulletin (bulletin_first_seen, written once per month by the ingest). */
const BULLETIN_SEEN = "SELECT first_seen_at FROM bulletin_first_seen ORDER BY bulletin_month DESC LIMIT 1";

/**
 * Each read this file makes for itself, one value apiece: a point read or the newest few rows of an index. Every page
 * render asked them one at a time, six of the reads that made up a third of the main database's (the server's readings,
 * Dec 28 2026), so they go as one statement.
 *
 * - dol: DOL's own as-of stamp, from the indexed column rather than the snapshot's JSON.
 * - refusals: the Eastern day State's refusals-by-ground table last changed here, from its load's summary doc.
 * - sampleDay, sampleAt: the day the USCIS sample's newest load is for and when it was loaded, from the load's own small
 *   document. The 4.5 MB blocks document holds the same day, but SQLite parses it whole for one field.
 * - reported: when people's reported timelines were last summed, the summary's own integer stamp.
 * - programs: when DOL's other three programs were last asked, from the newest runs alone: about 30 are recorded a day.
 */
const OWN_READS = {
  dol: "SELECT perm_as_of FROM processing_times ORDER BY perm_as_of DESC LIMIT 1",
  bulletin: BULLETIN_SEEN,
  refusals: "SELECT json_extract(json, '$.changedOn') FROM perm_docs WHERE key = 'visa_refusals_summary'",
  sampleDay: "SELECT json_extract(json, '$.as_of') FROM perm_docs WHERE key = 'uscis_sample'",
  sampleAt: "SELECT json_extract(json, '$.loaded_at') FROM perm_docs WHERE key = 'uscis_sample'",
  reported: "SELECT built_at FROM reported_summary WHERE key = 'all'",
  programs:
    "SELECT json_group_object(program, at) FROM (SELECT program, MAX(finished_at) AS at FROM sweep_runs " +
    "WHERE id > (SELECT MAX(id) FROM sweep_runs) - 60 AND program IN ('pwd', 'lca', 'seasonal') GROUP BY program)",
} as const;

type OwnRead = keyof typeof OWN_READS;
type OwnValues = Record<OwnRead, number | string | null>;
const OWN_KEYS = Object.keys(OWN_READS) as OwnRead[];
const OWN_STATEMENT = `SELECT ${OWN_KEYS.map((k) => `(${OWN_READS[k]}) AS ${k}`).join(", ")}`;

/** A fault in one source's own table or document, which the other sources don't share. A busy database isn't one. */
const ONE_SOURCE_FAULT = /no such (?:table|column)|malformed JSON/i;

/**
 * Every value of OWN_READS, null where a source has none. When one source's table or document is at fault the reads go
 * one by one, so it alone is left out and named; any other failure leaves them all out, with nothing asked again of a
 * database that is already refusing.
 */
async function ownValues(): Promise<Partial<OwnValues>> {
  try {
    return (await one<OwnValues>(OWN_STATEMENT)) ?? {};
  } catch (error) {
    if (!ONE_SOURCE_FAULT.test(String(error))) return softFail<Partial<OwnValues>>("dateSources.own", {})(error);
    const each = await Promise.all(
      OWN_KEYS.map(async (k) => [k, await safely(k, async () => (await one<{ v: number | string | null }>(`SELECT (${OWN_READS[k]}) AS v`))?.v ?? null)] as const),
    );
    return Object.fromEntries(each);
  }
}

/** The Eastern day this site first held the newest bulletin. */
export async function bulletinDay(): Promise<string | null> {
  return dayOf(stamp((await one<{ first_seen_at: number | string | null }>(BULLETIN_SEEN))?.first_seen_at));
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

const stamp = (at: number | string | null | undefined): number | null => (Number(at) > 0 ? Number(at) : null);

const dayOf = (at: number | null): string | null => (at === null ? null : easternDay(at));

/** The newest day among the datasets `wanted` picks. */
function newestOf(held: Awaited<ReturnType<typeof getFreshness>>, wanted: (dataset: string) => boolean): string | null {
  const days = Object.entries(held).flatMap(([dataset, f]) => (wanted(dataset) && f?.asOf ? [f.asOf] : []));
  return days.sort().at(-1) ?? null;
}

const text = (v: number | string | null | undefined): string | null => (v ? String(v) : null);

function programsReadAt(json: number | string | null | undefined): Pick<LiveTimes, "pwd" | "lca" | "seasonal"> {
  const got = JSON.parse(text(json) ?? "{}") as Record<string, number | string | null>;
  return Object.fromEntries(Object.entries(got).map(([program, at]) => [program, stamp(at)]));
}

export const getDateSources = cache(async (): Promise<DateSources> => {
  const [own, sweep, corpus, consular, visaWaits, borderWaits, airportWaits, nvc, refugees, uscisMonthly, wageCases, debarments, policy, courts, statePage, checks] = await Promise.all([
    ownValues(),
    safely("sweep", async () => (await getSweepCoverage())?.finishedOn ?? null),
    safely("corpus", async () => (await getFreshness())["perm-cases"]?.asOf ?? null),
    safely("consular", async () => (await getFreshness())["iv-scheduling"]?.asOf ?? null),
    safely("visaWaits", async () => (await getFreshness())["visa-wait-times"]?.asOf ?? null),
    safely("borderWaits", async () => (await getFreshness())["border-waits"]?.asOf ?? null),
    safely("airportWaits", async () => (await getFreshness())["cbp-airport-waits"]?.asOf ?? null),
    safely("nvc", async () => (await getFreshness())["nvc-timeframes"]?.asOf ?? null),
    safely("refugees", async () => (await getFreshness())["refugee-admissions"]?.asOf ?? null),
    safely("uscisMonthly", async () => (await getFreshness())["uscis-monthly-forms"]?.asOf ?? null),
    safely("wageCases", async () => (await getFreshness())["whd-cases"]?.asOf ?? null),
    safely("debarments", async () => (await getFreshness())["debarments"]?.asOf ?? null),
    safely("policy", async () => newestOf(await getFreshness(), (d) => d.startsWith("policy-"))),
    safely("courts", async () => (await getFreshness())["eoir-courts"]?.asOf ?? null),
    safely("statePage", async () => newestOf(await getFreshness(), (d) => (STATE_PAGE_DATASETS as readonly string[]).includes(d))),
    safely("checks", getCheckTimes),
  ]);
  const reported = stamp(own.reported);
  const uscisSample = text(own.sampleDay);
  return {
    sweep, corpus, consular, visaWaits, borderWaits, airportWaits, nvc, refugees, uscisMonthly, wageCases, debarments, policy, courts, statePage, uscisSample,
    dol: text(own.dol),
    bulletin: dayOf(stamp(own.bulletin)),
    refusals: text(own.refusals),
    reported: dayOf(reported),
    posts: postsDay(),
    readAt: { perm: checks?.newest ?? null, uscis: uscisSample ? stamp(own.sampleAt) : null, reported, ...programsReadAt(own.programs) },
  };
});
