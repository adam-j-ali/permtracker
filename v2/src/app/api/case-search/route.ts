import { NextResponse } from "next/server";

import { NO_MATCH_MESSAGE, planCaseSearch } from "@/lib/caseSearchRequest";
import { unifiedSearch, type UnifiedCase } from "@/lib/db/unifiedSearch";
import { casesToCsv } from "@/lib/caseSearchCsv";
import { CASE_SEARCH_SPEC, RESULT_PAGE_PARAMS } from "@/lib/lists/caseSearchList";
import { serveListPage, sortedListView } from "@/lib/lists/serveList";
import { CSV_ROW_CAP, readListAsk } from "@/lib/lists/serverList";
import { wholeSearch } from "@/lib/lists/wholeLists";
import { listPagingRefusal, takeListPage } from "@/lib/net/deepPaging";

/**
 * One search across PERM, prevailing wage requests, H-1B LCAs and H-2A and H-2B.
 *
 * A ROUTE, NOT A PAGE PARAM. Reading `searchParams` in the page would make it
 * dynamic, and every visit would then be a server render against the database. That
 * is the cost that read 11.6 billion rows in two days in August. The page
 * stays static and the search is one JSON request.
 *
 * ## The route enforces the plan; the UI only explains it
 *
 * `filterAvailability` decides which narrowing a lead can carry, and the page
 * uses the same function to grey the controls out. But a greyed-out control is
 * a courtesy, not a control: this endpoint is public and anyone can hand-craft
 * a URL. So every filter the lead cannot serve is DROPPED here before any SQL
 * is built, and the response says which ones were dropped. Leaving that to the
 * browser is how a state-plus-wage search - measured at 44.7 seconds and a
 * 67,742-row walk - would reach production through a URL nobody typed in a
 * form.
 *
 * ## Two fields arrive as words and leave as keys
 *
 * A law firm and an occupation are searched as an EQUALITY on a slug or a SOC
 * code, because an equality is what lets the index supply the ordering: the
 * biggest firm in the corpus answers in 0.67 s that way and forces a sort over
 * 48,317 rows as a prefix range. So the typed words are resolved against
 * `perm_entities` first and the answer names which one it used, with the other
 * matches offered - DOL prints one firm under several spellings and the reader
 * has to be able to see that rather than wonder.
 *
 * ## `format=csv` is the same answer, not a bigger one
 *
 * The download runs through every guard above and the same `unifiedSearch`
 * call, so it holds at most `UNIFIED_MAX` rows (1,000, the ceiling a download
 * is held to) and costs what the JSON answer costs. A refusal is still a JSON
 * 400: a CSV of an error would open in a spreadsheet as one odd cell. It comes
 * in the table's order and stage choice, and counts against the address.
 *
 * ## A page, never the answer (Nov 29 2026)
 *
 * The JSON is one page of the answer, at most 100 rows, in the table's order and
 * stage choice, counted against the reader's address (src/lib/net/deepPaging.ts).
 * Until then it was the whole answer, up to 1,000 rows, and the browser sorted
 * and paged it.
 */

export const revalidate = 0;

const bad = (message: string) => NextResponse.json({ error: message }, { status: 400 });

const filedDaysCache = new WeakMap<readonly UnifiedCase[], { day: string; n: number }[]>();

/** How many of the answer's filings were filed on each day: the case finder offers the nearby days from it. */
function filedDaysOf(rows: readonly UnifiedCase[]): { day: string; n: number }[] {
  const hit = filedDaysCache.get(rows);
  if (hit) return hit;
  const tally = new Map<string, number>();
  for (const r of rows) if (r.filedOn) tally.set(r.filedOn, (tally.get(r.filedOn) ?? 0) + 1);
  const out = [...tally].map(([day, n]) => ({ day, n })).sort((a, b) => a.day.localeCompare(b.day));
  filedDaysCache.set(rows, out);
  return out;
}

/** What an answer that ran no search carries for the table: nothing to page. */
const NO_PAGE = { offset: 0, matched: 0, all: 0, facetOptions: {}, csvNote: null, suggestions: [], filedDays: [] };

export async function GET(request: Request): Promise<NextResponse> {
  const p = new URL(request.url).searchParams;
  // THE TABLE'S PAGE IS READ APART FROM THE SEARCH (Nov 29 2026). The results table asks for one page of an answer
  // (`sort`, `dir`, `f-stage`, `offset`, `limit`), so those never reach the search's plan, and its `limit` names the
  // page, never the search's read. A caller with no `sort` (the case finder's nearby days) keeps `limit` as the read's
  // size, and still gets one page.
  const table = p.get("sort") !== null;
  const searchP = new URLSearchParams(p);
  for (const k of RESULT_PAGE_PARAMS) searchP.delete(k);
  if (table) searchP.delete("limit");
  try {
    // Every guard, the lead and the filters it can carry: src/lib/caseSearchRequest.ts.
    const plan = await planCaseSearch(searchP);
    if (plan.kind === "bad") return bad(plan.message);

    if (plan.kind === "noMatch") {
      // A filled box that names nothing: said in words, never answered by
      // dropping the box or by the closest other name.
      if (plan.csv) return bad(NO_MATCH_MESSAGE[plan.field]);
      return NextResponse.json({
        ...NO_PAGE,
        rows: [],
        counts: { perm: 0, pwd: 0, lca: 0, seasonal: 0 },
        truncated: false,
        capped: false,
        skipped: { live: false, published: false, because: [] },
        lead: null,
        resolved: plan.resolved,
        dropped: [],
        needsLead: false,
        noMatch: { field: plan.field, message: NO_MATCH_MESSAGE[plan.field] },
      });
    }

    if (plan.kind === "needsLead") {
      // A download of nothing is a refusal, not an empty file: a spreadsheet
      // with a header row and no cases reads as "nothing matched".
      if (plan.csv) return bad("a download needs an employer, case number, law firm, state, occupation or stage");
      // Not a 400: nothing was malformed, there is simply no column an index
      // can lead with. The page renders this as guidance, not as an error.
      return NextResponse.json({
        ...NO_PAGE,
        rows: [],
        counts: { perm: 0, pwd: 0, lca: 0, seasonal: 0 },
        truncated: false,
        capped: false,
        skipped: { live: false, published: false, because: [] },
        lead: null,
        resolved: plan.resolved,
        dropped: [],
        needsLead: true,
      });
    }

    // The answer is read once and kept fifteen minutes per server copy (an incomplete one never), so turning the
    // table's pages costs no second search. `s`, the page's mark for a search pressed again, is part of the key.
    const searchKey = [...searchP.entries()]
      .filter(([k]) => k !== "format")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    const result = await wholeSearch(searchKey, () => unifiedSearch(plan.args));
    const { rows: answer, ...facts } = result;
    // The table's order and stage choice; with no `sort`, the answer's own order.
    const asked = readListAsk(p, CASE_SEARCH_SPEC, { sort: "", desc: true, limit: 25 });
    const ask = table ? asked : { ...asked, sort: "", limit: Math.min(asked.limit, plan.args.limit ?? asked.limit) };
    // An answer missing a part of the record that failed to read isn't kept:
    // the next request should try that part again.
    const cache = result.unread.length > 0
      ? "no-store"
      : "public, s-maxage=900, stale-while-revalidate=3600";
    if (plan.csv) {
      // A spreadsheet can't carry the page's warning, and a file missing a source reads as "nothing matched":
      // refuse it, naming what couldn't be read, so the person tries again.
      if (result.unread.length > 0) {
        return NextResponse.json(
          { error: `Part of the record couldn't be read just now (${result.unread.join(", ")}). Try the download again in a minute.` },
          { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } },
        );
      }
      // The file holds at most 1,000 rows in the table's order and stage choice (owner, Nov 29 2026), counted
      // against the address like a page. An answer that stopped at its cap says so in the file's name.
      const rows = sortedListView(`search:${searchKey}`, answer, CASE_SEARCH_SPEC, ask).slice(0, CSV_ROW_CAP);
      const taken = takeListPage("caseSearch", request, 0, Math.max(1, rows.length));
      if (!taken.ok) return listPagingRefusal(taken.retryAfter);
      const more = result.truncated || result.capped;
      return new NextResponse(casesToCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="permtracker-case-search${more ? `-first-${rows.length}` : ""}.csv"`,
          "Cache-Control": cache,
        },
      });
    }
    // One page of the answer, at most 100 rows, counted against the address; the answer's facts (counts by program,
    // what was skipped, the order) ride along, and the filing days it holds, for the case finder's nearby days.
    return serveListPage(request, {
      list: "caseSearch",
      ask,
      key: `search:${searchKey}`,
      load: async () => answer,
      spec: CASE_SEARCH_SPEC,
      // The corpus changes twice a day. A short shared cache absorbs the
      // repeat of an identical search without letting a day-old answer stand.
      headers: { "Cache-Control": cache },
      extra: {
        ...facts,
        resolved: plan.resolved,
        dropped: plan.dropped,
        needsLead: false,
        filedDays: filedDaysOf(answer),
      },
    });
  } catch (err) {
    // Named, so a failure here is distinguishable in the logs from a miss.
    console.error("[caseSearch] failed", err);
    return NextResponse.json({ error: "search unavailable" }, { status: 503 });
  }
}
