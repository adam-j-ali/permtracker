import { NextResponse } from "next/server";

import { easternDay } from "@convex/lib/time";

import { RANGE_DAYS_MAX } from "@/lib/changeFeedRange";
import { CHANGE_SPEC } from "@/lib/lists/activityList";
import { olderPageRefusal, serveListPage } from "@/lib/lists/serveList";
import { readListAsk } from "@/lib/lists/serverList";
import { wholeChangeRange } from "@/lib/lists/wholeLists";
import { MS_PER_DAY } from "@/lib/time";

/**
 * FLAG adjudication events we observed, one day (`date`) or the days of a range (`dates`, up to seven), a page at a
 * time. PERM, prevailing wage and LCA.
 *
 * WHY AN API ROUTE RATHER THAN A PAGE PARAM. Reading `searchParams` in
 * `/perm-decision-activity` would make that page dynamic, and a dynamic page
 * on this site pays its database cost once per REQUEST instead of once per
 * regeneration. That is what took Turso to 11.58 billion rows read in two days
 * in August. The page stays static and the browser fetches this instead.
 *
 * A PAGE, NOT THE DAY (Nov 29 2026). This answered a whole day, up to 5,000 rows, and the browser searched,
 * filtered, sorted and paged it. Now the browser sends the reader's picks and this answers that one page, at most
 * 100 rows, sorted with the table's own columns (src/lib/lists/activityList.ts) and counted against the reader's
 * address (src/lib/net/deepPaging.ts). Each day is read once per window per server copy (src/lib/lists/wholeLists.ts),
 * with the same bounded read as before, so the database cost is what the edge cache kept it at. The answer carries
 * the days' figures (`day`: totals, programs, the kinds of change) for the controls, whatever the filters.
 *
 * WHAT THIS ROUTE DELIBERATELY DOES NOT DO: recompute the picker's day list.
 * The client already holds that list from the prerendered HTML, so the read here
 * is bounded to the days asked: a range on `changed_at` served by
 * `case_events_recent`, plus a primary-key join for the employer.
 *
 * Reachable by strangers, so the guards are cheap and ordered by cost:
 *   1. each date must be exactly `YYYY-MM-DD` (a shape test, no allocation), and at most seven are read;
 *   2. it must fall inside the window the record can possibly cover, which is
 *      arithmetic and touches no database. Without it a crawler could spray
 *      arbitrary dates and mint a cache entry plus an indexed miss for each;
 *   3. a page holds 100 rows at most, enforced here rather than trusted from the caller.
 *
 * A day inside the window that holds nothing answers 200 with an empty day,
 * not 404: "DOL recorded nothing we saw" is a real answer, and the picker only
 * offers days that do hold something.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * How far back a date may be asked about.
 *
 * The event record began 2026-08-27 and cannot be extended backwards, so this
 * is generous rather than tight - it exists to bound the key space, not to
 * describe the data. The page says what the record actually covers.
 */
const MAX_AGE_DAYS = 400;

export async function GET(request: Request): Promise<NextResponse> {
  const p = new URL(request.url).searchParams;

  // `dates` is a range's days, newest first, as the browser plans them; `date` a single day.
  const raw = p.get("dates") ?? p.get("date");
  const dates = raw === null ? [] : raw.split(",", RANGE_DAYS_MAX + 1);
  if (dates.length === 0 || dates.length > RANGE_DAYS_MAX || !dates.every((d) => DATE_RE.test(d))) {
    return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  }

  // What may be asked for is bounded by the latest day any clock shows; the day still open is DOL's, the Eastern one.
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const openDay = easternDay();
  for (const date of dates) {
    const asked = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(asked) || asked > today || asked < today - MAX_AGE_DAYS * MS_PER_DAY) {
      return NextResponse.json(
        { error: `date must be within the last ${MAX_AGE_DAYS} days` },
        { status: 400 },
      );
    }
  }
  // A page opened before Nov 30 2026 asks for the whole day (`?date=...&limit=5000`) and reads `day.changes`.
  const older = olderPageRefusal(p);
  if (older) return older;
  const unique = [...new Set(dates)].sort().reverse();
  const range = await wholeChangeRange(unique, openDay);
  const { changes, ...day } = range;

  return serveListPage(request, {
    list: "changes",
    ask: readListAsk(p, CHANGE_SPEC, { sort: "employer", desc: false, limit: 25 }),
    key: `changes:${unique.join(",")}`,
    load: async () => changes,
    spec: CHANGE_SPEC,
    headers: {
      // A past day cannot gain events; today's can. Cache the settled ones
      // hard and today's briefly. By the UTC day, an evening's answer was kept a day with the day still filling.
      "Cache-Control": unique[0]! >= openDay
        ? "public, s-maxage=600, stale-while-revalidate=3600"
        : "public, s-maxage=86400, stale-while-revalidate=86400",
    },
    extra: { day },
  });
}
