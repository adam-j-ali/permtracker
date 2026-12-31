import { NextResponse } from "next/server";

import { findCase } from "@/lib/findCase";
import { FINDER_PROGRAMS, NEARBY_DAYS, isFinderProgram, type FinderAsk, type FinderProgram } from "@/lib/caseFinder";
import { CITY_MAX, INDEX_PROGRAMS } from "@/lib/finderQuery";
import { rows } from "@/lib/db/client";
import { HIDDEN } from "@/lib/db/records";
import { sweepDayOf, withStatusSince } from "@/lib/db/searchStatusSince";
import { withheldForBuiltIndexes } from "@/lib/search/withheldReady";
import { seriesOf, type Reader } from "@/lib/search/engine";
import { parseSearch } from "@/lib/search/query";
import { searchOn } from "@/lib/search/switch";
import { easternDay } from "@convex/lib/time";
import { addDaysToISO } from "@convex/lib/dateValidation";

/**
 * GET /api/find-case?program=perm&employer=&title=&firm=&from=&to=: a case found from what a person knows about
 * it, for the finder under every case-number box (src/components/tools/CaseFinder.tsx). Each of the employer's
 * name, the job title, the law firm and the two filing dates is optional, and one of them is enough. How an ask is
 * read, and why dates more than a quarter apart need a name beside them, is in src/lib/findCase.ts.
 * Any DOL program the case index holds (`program`: perm, pwd, lca, seasonal, or h2a, h2b, cw1 alone), and beside the
 * boxes any of `state`, `city`, `dfrom` and `dto` (the days DOL decided it), `wmin` and `wmax` (the yearly wage) and
 * `sort` (src/lib/finderQuery.ts FINDER_SORTS).
 *
 * A ROUTE, NOT A PAGE PARAM: the pages that carry the finder stay static, and the search is one JSON request.
 *
 * Lengths are cut before anything walks a string. An ask the rules refuse answers 400 with the sentence the
 * finder shows; a failed read answers 503, never an empty list. Statuses move with each sweep, so an answer may be
 * kept for fifteen minutes.
 */
export const revalidate = 0;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const read: Reader = (sql, args) => rows(sql, args);
const CACHED = { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" };

/**
 * view=nearby&program=&employer=&day=: the days a week either side of `day` that the name was filed on, with how
 * many, read through the one search (src/lib/search/engine.ts). The finder asks it when a name misses its day. It
 * lives on this route, not the search's: the search sits behind Cloudflare's browser check, and the case box runs in
 * frames on other sites (scripts/data/data_routes.json). It carries one name's counts over fifteen days, no rows.
 */
async function nearby(program: FinderProgram, employer: string, day: string): Promise<NextResponse> {
  if (!employer || employer.length > 120 || !DAY.test(day)) {
    return NextResponse.json({ error: "nearby needs a name of up to 120 characters and a day as YYYY-MM-DD" }, { status: 400 });
  }
  const unavailable = () => NextResponse.json({ error: "the nearby days couldn't be read just now" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!searchOn()) return unavailable();
  const { query } = parseSearch(
    new URLSearchParams({
      q: employer,
      programs: INDEX_PROGRAMS[program].join(","),
      filed_from: addDaysToISO(day, -NEARBY_DAYS),
      filed_to: addDaysToISO(day, NEARBY_DAYS),
    }),
  );
  try {
    // Asked by words: a name withheld at its owner's request counts nowhere in them (plan.ts whereOf).
    const points = await seriesOf({ ...query, withheld: await withheldForBuiltIndexes(HIDDEN) }, "day", "filed", read, easternDay());
    const days = points.filter((pt) => pt.total > 0).map((pt) => ({ day: pt.period.start, n: pt.total }));
    return NextResponse.json({ days }, { headers: CACHED });
  } catch (e) {
    console.error("[find-case] nearby read failed", e);
    return unavailable();
  }
}

const text = (p: URLSearchParams, key: string, max: number) => (p.get(key) ?? "").slice(0, max + 1).trim();
/** A wage bound: whole dollars, or null when left out. Anything else reads as NaN, which the finder refuses in words. */
const dollars = (p: URLSearchParams, key: string): number | null => {
  const raw = text(p, key, 12);
  return raw === "" ? null : /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
};

/** The filters beside the boxes, each only when given, so an ask without them reads as it always did. */
function filtersOf(p: URLSearchParams): Partial<FinderAsk> {
  const out: Partial<FinderAsk> = {};
  const state = text(p, "state", 2);
  const city = text(p, "city", CITY_MAX);
  const dfrom = text(p, "dfrom", 10);
  const dto = text(p, "dto", 10);
  const wmin = dollars(p, "wmin");
  const wmax = dollars(p, "wmax");
  const sort = text(p, "sort", 20);
  if (state) out.state = state;
  if (city) out.city = city;
  if (dfrom) out.decidedFrom = dfrom;
  if (dto) out.decidedTo = dto;
  if (wmin !== null) out.wageMin = wmin;
  if (wmax !== null) out.wageMax = wmax;
  if (sort) out.sort = sort;
  return out;
}

export async function GET(req: Request): Promise<NextResponse> {
  const p = new URL(req.url).searchParams;
  const program = text(p, "program", 12).toLowerCase() || "perm";
  const employer = text(p, "employer", 120);
  const title = text(p, "title", 80);
  const firm = text(p, "firm", 120);
  const from = text(p, "from", 10);
  const to = text(p, "to", 10);
  if (!isFinderProgram(program)) {
    return NextResponse.json({ error: `program must be one of ${FINDER_PROGRAMS.join(", ")}` }, { status: 400 });
  }
  if (p.get("view") === "nearby") return nearby(program, employer, text(p, "day", 10));
  if (employer.length > 120 || firm.length > 120 || title.length > 80) {
    return NextResponse.json({ error: "employer and firm take up to 120 characters, title up to 80" }, { status: 400 });
  }
  try {
    const got = await findCase(program, { employer, title, firm, from, to, ...filtersOf(p) }, easternDay());
    if (!got.ok) return NextResponse.json({ error: got.message, why: got.why }, { status: 400 });
    // How long each has held its status, and the day the waiting ones were last asked about: the list's own lines.
    const [cases, checked] = await Promise.all([withStatusSince(program, got.answer.cases), sweepDayOf(program)]);
    // An empty field is left out, not spelled "null": a quarter of LCAs is a long list.
    const body = JSON.stringify({ ...got.answer, cases, checked }, (_k, v) => (v === null ? undefined : v));
    return new NextResponse(body, { headers: { "Content-Type": "application/json", ...CACHED } });
  } catch (e) {
    console.error("[find-case] read failed", e);
    return NextResponse.json({ error: "DOL's record couldn't be read just now, so try again in a minute" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
