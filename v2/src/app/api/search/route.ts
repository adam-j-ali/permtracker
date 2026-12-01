import { NextResponse } from "next/server";

import { easternDay } from "@/lib/time";
import { rows } from "@/lib/db/client";
import { listPagingRefusal, takeListPage } from "@/lib/net/deepPaging";
import { facetsOf, searchCases, seriesOf, type Reader, type SearchRow } from "@/lib/search/engine";
import { GRAINS, type Grain } from "@/lib/search/periods";
import { FACET_FIELDS, type FacetField, type Lens } from "@/lib/search/plan";
import { parseSearch, searchToParams } from "@/lib/search/query";

/**
 * The master search's one route (U1, Dec 2026): every list, board and the API ask the case index through it.
 *
 * `view=list` (the default) answers one page of cases and the count of every match; `view=series` the counts by
 * period (`grain`: day, week, month, quarter, fy, year) and status group, by the filing or the decision date
 * (`lens`); `view=facets` how many cases each value of one filter (`field`) holds within the others. The search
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

/** The site's database client: statements naming lca_search go to the LCA database, names withheld are masked. */
const read: Reader = (sql, args) => rows(sql, args);

/** A case as the answer carries it: the index's columns under the site's names, the sources as a list. */
function caseOf(r: SearchRow) {
  return {
    program: r.program,
    caseNumber: r.case_number,
    status: r.status,
    statusGroup: r.status_group,
    filedOn: r.filed_on,
    decidedOn: r.decided_on,
    decidedSeen: r.decided_seen === 1,
    employer: r.employer,
    employerSlug: r.employer_slug,
    jobTitle: r.job_title,
    state: r.state,
    wageYearly: r.wage_yearly === null ? null : Number(r.wage_yearly),
    firm: r.firm,
    firmSlug: r.firm_slug,
    form: r.form,
    sources: r.sources ? r.sources.split(",") : [],
  };
}

const CACHE = { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" };

export async function GET(request: Request): Promise<NextResponse> {
  if (process.env.SEARCH_API !== "on") return NextResponse.json({ error: "not_found" }, { status: 404 });
  const p = new URL(request.url).searchParams;
  const { query, refused } = parseSearch(p);
  const view = p.get("view") ?? "list";
  try {
    if (view === "list") {
      const taken = takeListPage("caseSearch", request, (query.page - 1) * query.per, query.per);
      if (!taken.ok) return listPagingRefusal(taken.retryAfter);
      const answer = await searchCases(query, read);
      return NextResponse.json(
        {
          rows: answer.rows.map(caseOf),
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
      const points = await seriesOf(query, grain, lens, read, easternDay());
      return NextResponse.json({ points, refused, query: searchToParams(query).toString() }, { headers: CACHE });
    }
    if (view === "facets") {
      const field = p.get("field") as FacetField;
      if (!(FACET_FIELDS as readonly string[]).includes(field)) {
        return bad(`"${field ?? ""}" isn't a filter that has counts: ${FACET_FIELDS.join(", ")}`);
      }
      const values = await facetsOf(query, field, read);
      return NextResponse.json({ values, refused }, { headers: CACHE });
    }
    return bad(`"${view}" isn't a view this search has: list, series or facets`);
  } catch (err) {
    if (err instanceof Error && /periods: pick a longer period/.test(err.message)) return bad(err.message);
    // Named, so a failure here reads apart from a miss in the logs.
    console.error("[search] failed", err);
    return NextResponse.json({ error: "search unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
