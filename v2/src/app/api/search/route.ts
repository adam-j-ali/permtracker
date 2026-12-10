import { NextResponse } from "next/server";

import { easternDay } from "@/lib/time";
import { rows } from "@/lib/db/client";
import { listPagingRefusal, takeListPage } from "@/lib/net/deepPaging";
import { PRESETS, type Preset } from "@/lib/search/compare";
import { caseOf } from "@/lib/search/caseOf";
import { CHIP_COUNT_BUDGET_MS, chipCountsWithin, compareOf, searchCases, seriesOf, type Reader } from "@/lib/search/engine";
import { statusSinceOf } from "@/lib/db/searchStatusSince";
import { GRAINS, type Grain } from "@/lib/search/periods";
import { FACET_FIELDS, type FacetField, type Lens } from "@/lib/search/plan";
import { dayBound, parseSearch, searchToParams } from "@/lib/search/query";
import { indexUpdatedAt } from "@/lib/search/freshness";
import { searchOn } from "@/lib/search/switch";

/**
 * The master search's one route (U1, Dec 2026): every list, board and the API ask the case index through it.
 *
 * `view=list` (the default) answers one page of cases and the count of every match; `view=series` the counts by
 * period (`grain`: day, week, month, quarter, fy, year) and status group, by the filing or the decision date
 * (`lens`); `view=facets` how many cases each value of one filter (`field`) holds within the others; `view=compare`
 * two periods (`preset` from src/lib/search/compare.ts, centred on the `grain` period holding `focus`, today's when
 * left out) counted by status, with the change between them. An old link's `occupation=<its page's slug>` is read
 * as that occupation's job code, and the answer's address carries the code. The search
 * itself is the address the master search page writes (src/lib/search/query.ts), and the answer carries it back in its
 * shortest form.
 *
 * GUARDED LIKE EVERY DATA ROUTE: a page at a time (at most 100 rows), each counted against the reader's address with
 * the case search's allowance (src/lib/net/deepPaging.ts), so the two searches share one budget. It answers 404 until
 * SEARCH_API is "on", which goes on only once nginx's script gate and Cloudflare's browser check name it
 * (scripts/data/data_routes.json): no data is served before its guards are in place.
 *
 * A failed read is a 503, never an empty answer: an empty list reads as "no cases".
 */

export const revalidate = 0;

const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });

/** The site's database client: statements naming the case index go to its own database, names withheld are masked. */
const read: Reader = (sql, args) => rows(sql, args);
/** The chip counts' reader: a shorter deadline, so a slow count frees its read slot early (chipCountsWithin). */
const countRead: Reader = (sql, args) => rows(sql, args, { deadlineMs: CHIP_COUNT_BUDGET_MS });

const CACHE = { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" };
const SHORT_CACHE = { "Cache-Control": "public, s-maxage=60" };

const OCCUPATION_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$/;

/**
 * An occupation an old link names by its page (`occupation=software-developers`, from the wage and law firm pages),
 * set as the job code the index holds, in place. A code given as the occupation is taken as it is. Returns what
 * couldn't be read, in words.
 */
async function readOccupation(p: URLSearchParams): Promise<string[]> {
  const occupation = (p.get("occupation") ?? "").trim().slice(0, 120);
  if (!occupation || p.get("soc")) return [];
  if (/^\d{2}-\d{4}/.test(occupation)) {
    p.set("soc", occupation);
    return [];
  }
  const found = OCCUPATION_SLUG_RE.test(occupation)
    ? await rows<{ code: string | null }>("SELECT code FROM perm_entities WHERE kind = 'occupation' AND slug = ?", [occupation])
    : [];
  const code = found[0]?.code;
  if (code && /^\d{2}-\d{4}/.test(code)) {
    p.set("soc", code.slice(0, 7));
    return [];
  }
  return [`No occupation page is called "${occupation}", so it was left out`];
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!searchOn()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const p = new URL(request.url).searchParams;
  const view = p.get("view") ?? "list";
  try {
    const occupationRefused = await readOccupation(p);
    const parsed = parseSearch(p);
    const query = parsed.query;
    const refused = [...occupationRefused, ...parsed.refused];
    if (view === "list") {
      const taken = takeListPage("caseSearch", request, (query.page - 1) * query.per, query.per);
      if (!taken.ok) return listPagingRefusal(taken.retryAfter);
      const [answer, updatedAt] = await Promise.all([searchCases(query, read), indexUpdatedAt()]);
      // How long each wage request, LCA or seasonal case has held its status, from DOL's live record.
      const cases = answer.rows.map(caseOf);
      const since = await statusSinceOf(cases);
      return NextResponse.json(
        {
          rows: cases.map((c) => ({ ...c, ...since.get(c.caseNumber) })),
          updatedAt,
          total: answer.total,
          page: answer.page,
          per: query.per,
          refused: [...refused, ...answer.refused],
          ...(answer.direct ? { direct: answer.direct } : {}),
          query: searchToParams(query).toString(),
        },
        { headers: CACHE },
      );
    }
    if (view === "series") {
      const grain = (p.get("grain") ?? "month") as Grain;
      const lens = (p.get("lens") ?? "filed") as Lens;
      if (!(GRAINS as readonly string[]).includes(grain)) return bad(`"${grain}" isn't a period: day, week, month, quarter, fy or year`);
      if (lens !== "filed" && lens !== "decided") return bad(`"${lens}" isn't a date to count by: filed or decided`);
      const [points, updatedAt] = await Promise.all([seriesOf(query, grain, lens, read, easternDay()), indexUpdatedAt()]);
      return NextResponse.json({ points, updatedAt, refused, query: searchToParams(query).toString() }, { headers: CACHE });
    }
    if (view === "facets") {
      const field = p.get("field") as FacetField;
      if (!(FACET_FIELDS as readonly string[]).includes(field)) {
        return bad(`"${field ?? ""}" isn't a filter that has counts: ${FACET_FIELDS.join(", ")}`);
      }
      const values = await chipCountsWithin(query, field, countRead);
      // Uncounted chips may be a busy minute: kept a minute, so the counts come back once the server is quiet.
      return NextResponse.json({ values, refused }, { headers: values === null ? SHORT_CACHE : CACHE });
    }
    if (view === "compare") {
      const preset = (p.get("preset") ?? "previous") as Preset;
      const grain = (p.get("grain") ?? "month") as Grain;
      const lens = (p.get("lens") ?? "filed") as Lens;
      if (!(PRESETS as readonly string[]).includes(preset)) return bad(`"${preset}" isn't a comparison: ${PRESETS.join(", ")}`);
      if (!(GRAINS as readonly string[]).includes(grain)) return bad(`"${grain}" isn't a period: day, week, month, quarter, fy or year`);
      if (lens !== "filed" && lens !== "decided") return bad(`"${lens}" isn't a date to count by: filed or decided`);
      const focusRaw = p.get("focus");
      const focus = focusRaw ? dayBound(focusRaw, false) : null;
      if (focusRaw && !focus) return bad(`"${focusRaw.slice(0, 40)}" isn't a day, a month or a year to compare`);
      const [answer, updatedAt] = await Promise.all([
        compareOf(query, { preset, grain, lens, focus }, read, easternDay()),
        indexUpdatedAt(),
      ]);
      return NextResponse.json({ ...answer, updatedAt, refused, query: searchToParams(query).toString() }, { headers: CACHE });
    }
    return bad(`"${view}" isn't a view this search has: list, series, facets or compare`);
  } catch (err) {
    if (err instanceof Error && /periods: pick a longer period|hasn't started/.test(err.message)) return bad(err.message);
    // Receipts join the search once their table is built (scripts/build_case_index.py --family uscis): until then the
    // ask is told so, in words, never a failure.
    if (err instanceof Error && /no such table: uscis_search/.test(err.message)) {
      return bad("USCIS receipts are being added to search: they'll be here within the day. DOL's cases search as usual.");
    }
    // Named, so a failure here reads apart from a miss in the logs.
    console.error("[search] failed", err);
    return NextResponse.json({ error: "search unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
