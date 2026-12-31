import { NextResponse } from "next/server";

import { easternDay } from "@/lib/time";
import { rows } from "@/lib/db/client";
import { listPagingRefusal, takeListPage } from "@/lib/net/deepPaging";
import { MONTH_PRESETS, PRESETS, type Preset } from "@/lib/search/compare";
import { keptCounts, keptList, keptRead } from "@/lib/search/answerCache";
import { caseOf } from "@/lib/search/caseOf";
import { CHIP_COUNT_BUDGET_MS, chipCountsWithin, compareOf, searchCases, seriesOf, type Reader } from "@/lib/search/engine";
import { readLcaPay } from "@/lib/db/lcaCases";
import { getFreshness } from "@/lib/db/publicData";
import { getCheckedDays } from "@/lib/db/uscisSample";
import { statusSinceOf } from "@/lib/db/searchStatusSince";
import type { LcaPay } from "@/lib/lcaPay";
import { GRAINS, periodOf, shiftPeriod, type Grain } from "@/lib/search/periods";
import { grainFor } from "@/lib/search/recordTime";
import { FACET_FIELDS, finestOfSearch, idOf, letterLed, letterWindow, onlyWaiting, tablesFor, type FacetField, type IndexTable, type Lens } from "@/lib/search/plan";
import { dayBound, dolAsked, parseSearch, searchToParams, type SearchQuery } from "@/lib/search/query";
import { receiptsBuilt } from "@/lib/search/sortIndexes";
import { builtFor } from "@/lib/search/builtIndexes";
import { indexUpdatedAt } from "@/lib/search/freshness";
import { ranPastDeadline, tooBroadWords } from "@/lib/search/tooBroad";
import { withPermsUsing } from "@/lib/search/usedOn";
import { readCovers, type Cover } from "@/lib/search/covers";
import { FILE_OF, fileOnlyNote } from "@/lib/search/fileOnly";
import { searchOn } from "@/lib/search/switch";
import { countsMissing, courtNames, readCourtDecisions } from "@/lib/db/eoirDecisions";
import { CaseFileMissing, readCourtCases } from "@/lib/db/courtCases";
import { courtCsv, courtNameLabel, courtValueLabel, NAME_DIMS, type CourtDim, type CourtName } from "@/lib/search/courts";
import { caseCsv, PICK_FIRST } from "@/lib/search/courtCases";
import { CSV_ROW_CAP, csvFilename } from "@/lib/lists/serverList";
import { toCsv } from "@/lib/lists/csv";
import { hasEveryWord } from "@/lib/fuzzy";
import { HIDDEN, listsHolding, NoTimeView, readRecordCompare, readRecordSeries, readRecords, recordsMissing } from "@/lib/db/records";
import { letterIndexBuilt, withheldForBuiltIndexes } from "@/lib/search/withheldReady";
import { RECORD_SET_KEYS, recordCsv, recordSet } from "@/lib/search/records";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";

/**
 * The master search's one route (U1, Dec 2026): every list, board and the API ask the case index through it.
 *
 * `view=list` (the default) answers one page of cases and the count of every match; `view=series` the counts by
 * period (`grain`: day, week, month, quarter, fy, year) and status group, by the filing or the decision date
 * (`lens`); `view=facets` how many cases each value of one filter (`field`) holds within the others; `view=compare`
 * two periods (`preset` from src/lib/search/compare.ts, centred on the `grain` period holding `focus`, today's when
 * left out) counted by status, with the change between them. An old link's `occupation=<its page's slug>` is read
 * as that occupation's job code, and the answer's address carries the code.
 *
 * THE IMMIGRATION COURTS (Dec 14 2026) are a program of the same search (`programs=courts`), counts rather than cases:
 * `view=courts` answers one page of the decision counts grouped, filtered and sorted as the address asks
 * (src/lib/search/courts.ts), with the group count, the totals and the shown values' names; `format=csv` the same view
 * as a file of at most CSV_ROW_CAP groups; `view=court-names` every court, judge, nationality, case type and custody
 * code by name (`q` keeps those whose names hold the words). `view=court-cases` lists the cases themselves (Dec 27 2026,
 * src/lib/search/courtCases.ts), decided or waiting (`court_cases`), a page or a file at a time, once a court, a judge, a
 * nationality or a range of days narrows them; it's kept out of search engines. A search of the courts alone asks no DOL
 * view. The search
 * itself is the address the master search page writes (src/lib/search/query.ts), and the answer carries it back in its
 * shortest form.
 *
 * LISTS OF RECORDS (Dec 14 2026), employers and law firms as rows, are programs of the same search too
 * (`programs=perm-employers`, one list at a time, src/lib/search/recordSets.ts): `view=records` answers one page of the
 * list's rows, or its counts grouped as the address asks, with the count, the totals and each row's page;
 * `format=csv` the same view as a file of at most CSV_ROW_CAP rows. A list picked alone asks no DOL view. A list with
 * dates also answers `view=record-series` (its rows and figures by period, `grain`) and `view=record-compare` (two
 * periods, as `view=compare` takes them), by the date `<set>.on` names (src/lib/search/recordTime.ts).
 * `view=record-lists` names the lists holding one employer's or law firm's page (`family`, `slug`), with each count.
 *
 * GUARDED LIKE EVERY DATA ROUTE: a page at a time (at most 100 rows), each counted against the reader's address with
 * the case search's allowance (src/lib/net/deepPaging.ts), so the two searches share one budget. It answers 404 until
 * SEARCH_API is "on", which goes on only once nginx's script gate and Cloudflare's browser check name it
 * (scripts/data/data_routes.json): no data is served before its guards are in place.
 *
 * A failed read is a 503, never an empty answer: an empty list reads as "no cases".
 *
 * A search that reads the USCIS sample's receipts (Dec 9 2026) answers `X-Robots-Tag: noindex`, as the Privacy Policy
 * says of every page that lists a receipt number we checked. Until the receipts' table and its indexes are built
 * (scripts/build_case_index.py --family uscis, then --indexes), such a search reads nothing and says, in words, that
 * the receipts are being added; a list in an order whose own index isn't built yet keeps its default order past the
 * few cases it can sort on the fly (src/lib/search/sortIndexes.ts).
 */

export const revalidate = 0;

const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });

/** The site's database client: statements naming the case index go to its own database, names withheld are masked. */
const read: Reader = (sql, args, table, { withinMs, kept } = {}) => {
  const load = () => sourced(SOURCE_NAMES[table], rows(sql, args, withinMs ? { deadlineMs: withinMs } : {}));
  return kept ? keptRead(sql, args, load) : load();
};
/**
 * The chip counts' reader: a shorter deadline, so a slow count frees its read slot early (chipCountsWithin). A count the
 * list needs too (`kept`) is read once for both, with the list's own time.
 */
const countRead: Reader = (sql, args, table, options = {}) =>
  read(sql, args, table, options.kept ? options : { withinMs: Math.min(options.withinMs ?? CHIP_COUNT_BUDGET_MS, CHIP_COUNT_BUDGET_MS) });

/** What each index is called when it can't be read: a person's words, never a table's name. */
const SOURCE_NAMES: Record<IndexTable, string> = {
  case_search: "DOL's case records",
  lca_search: "LCA records",
  uscis_receipts: "USCIS receipt records",
};

/** A read that fails keeps its own error, marked with the source it was for. */
function sourced<T>(source: string, promise: Promise<T>): Promise<T> {
  return promise.catch((err: unknown) => {
    if (err instanceof Error) (err as Error & { source?: string }).source ??= source;
    throw err;
  });
}

const CACHE = { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" };
/** Seconds a read has run by its deadline for the search itself to be what was slow (the deadline is 20 s). */
const SLOW_READ_S = 10;
const SHORT_CACHE = { "Cache-Control": "public, s-maxage=60" };
/** A search that reads the receipts is kept out of search engines; any other answers as before. */
const robotsFor = (query: Parameters<typeof tablesFor>[0]): Record<string, string> =>
  tablesFor(query).includes("uscis_receipts") ? { "X-Robots-Tag": "noindex" } : {};

/** The receipts before their table and its indexes are built: said in words, as a list of records is, never "nothing". */
const receiptsBeingAdded = () =>
  NextResponse.json(
    { error: "USCIS receipts are being added to search: they'll be here once they're loaded. DOL's cases search as usual." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );


/** An employer's or a law firm's page, as its address writes it. */
const PAGE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,158}$/;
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

/** The most names one `court-names` answer with words holds of each kind: a box's worth. */
const NAMES_SHOWN = 8;

/** A court's or a judge's name with its page, for the box and the filter pickers. */
function namedValue(n: CourtName) {
  return { dim: n.dim, code: n.code, label: courtNameLabel(n), ...(n.href ? { href: n.href } : {}) };
}

/** A coded value's label from an answer's own names, or its code where EOIR names none. */
function namer(names: readonly CourtName[]): (dim: CourtDim, code: string) => string {
  const named = new Map(names.map((n) => [`${n.dim}\u0000${n.code}`, courtNameLabel(n)]));
  return (dim, code) => named.get(`${dim}\u0000${code}`) ?? courtValueLabel(dim, code);
}

async function courtsView(request: Request, p: URLSearchParams, query: SearchQuery, refused: string[]): Promise<NextResponse> {
  if (!query.court.on) return bad('Pick the immigration courts ("programs=courts") to count their decisions');
  const csv = p.get("format") === "csv";
  const page = csv ? 1 : query.page;
  const per = csv ? CSV_ROW_CAP : query.per;
  // Charged before the database is read, so a caller over its budget costs no read: a page at its place in the list,
  // a file at the most rows it can hold.
  const taken = takeListPage("caseSearch", request, csv ? 0 : (page - 1) * per, per);
  if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  const answer = await sourced("The immigration court figures", readCourtDecisions(query.court, query.text, page, per));
  if (csv) {
    const spec = courtCsv(query.court.group, namer(answer.names));
    const name = csvFilename("immigration-court-decisions.csv", answer.groups);
    return new NextResponse(toCsv({ filename: name, ...spec }, answer.rows) + "\n", {
      headers: { ...CACHE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
    });
  }
  return NextResponse.json(
    {
      rows: answer.rows,
      groups: answer.groups,
      total: answer.total,
      page: answer.page,
      per: answer.per,
      names: answer.names.map(namedValue),
      asOf: answer.asOf,
      fy: answer.fy,
      refused: [...refused, ...answer.refused],
      query: searchToParams(query).toString(),
    },
    { headers: CACHE },
  );
}

/** Single cases stay out of search engines, whatever links to this answer. */
const CASE_HEADERS = { ...CACHE, "X-Robots-Tag": "noindex" };

async function courtCasesView(request: Request, p: URLSearchParams, query: SearchQuery, refused: string[]): Promise<NextResponse> {
  const { kind } = query.court.cases;
  if (!kind) return bad("Say which court cases to list (court_cases=decided or court_cases=waiting)");
  const csv = p.get("format") === "csv";
  const page = csv ? 1 : query.page;
  const per = csv ? CSV_ROW_CAP : query.per;
  const taken = takeListPage("caseSearch", request, csv ? 0 : (page - 1) * per, per);
  if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  const answer = await sourced("The immigration court cases", readCourtCases(query.court, query.text, page, per));
  if (csv) {
    if (answer.needs) return bad(PICK_FIRST);
    const name = csvFilename(`immigration-court-cases-${kind}.csv`, answer.total);
    return new NextResponse(toCsv({ filename: name, ...caseCsv(kind, namer(answer.names)) }, answer.rows) + "\n", {
      headers: { ...CASE_HEADERS, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
    });
  }
  return NextResponse.json(
    { ...answer, names: answer.names.map(namedValue), refused: [...refused, ...answer.refused], query: searchToParams(query).toString() },
    { headers: CASE_HEADERS },
  );
}

async function recordsView(request: Request, p: URLSearchParams, query: SearchQuery, refused: string[]): Promise<NextResponse> {
  const set = recordSet(query.records.set);
  if (!set) return bad(`Pick a list of records to read it (programs=${RECORD_SET_KEYS.join(", programs=")})`);
  const csv = p.get("format") === "csv";
  const page = csv ? 1 : query.page;
  const per = csv ? CSV_ROW_CAP : query.per;
  // Charged before the database is read, so a caller over its budget costs no read: a page at its place in the list,
  // a file at the most rows it can hold.
  const taken = takeListPage("caseSearch", request, csv ? 0 : (page - 1) * per, per);
  if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  const answer = await sourced(set.label, readRecords(query.records, query.text, page, per));
  if (csv) {
    const spec = recordCsv(set, query.records, SITE_URL);
    const name = csvFilename(`${set.key}.csv`, answer.groups);
    return new NextResponse(toCsv({ filename: name, ...spec }, answer.rows) + "\n", {
      headers: { ...CACHE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
    });
  }
  return NextResponse.json(
    { ...answer, refused: [...refused, ...answer.refused], query: searchToParams(query).toString() },
    { headers: CACHE },
  );
}

/** A list's bars by period, or two of its periods side by side. */
async function recordTimeView(request: Request, p: URLSearchParams, query: SearchQuery, refused: string[], comparing: boolean): Promise<NextResponse> {
  const set = recordSet(query.records.set);
  if (!set) return bad("Pick a list of records to count by period (programs=<list>)");
  const grain = (p.get("grain") ?? "month") as Grain;
  if (!(GRAINS as readonly string[]).includes(grain)) return bad(`"${grain}" isn't a period: day, week, month, quarter, fy or year`);
  const taken = takeListPage("caseSearch", request, 0, 1);
  if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  if (!comparing) {
    const series = await sourced(set.label, readRecordSeries(query.records, query.text, grain));
    return NextResponse.json({ ...series, refused: [...refused, ...series.refused], query: searchToParams(query).toString() }, { headers: CACHE });
  }
  const preset = (p.get("preset") ?? "previous") as Preset;
  if (!(PRESETS as readonly string[]).includes(preset)) return bad(`"${preset}" isn't a comparison: ${PRESETS.join(", ")}`);
  const focusRaw = p.get("focus");
  const focus = focusRaw ? dayBound(focusRaw, false) : null;
  if (focusRaw && !focus) return bad(`"${focusRaw.slice(0, 40)}" isn't a day, a month or a year to compare`);
  const answer = await sourced(set.label, readRecordCompare(query.records, query.text, { preset, grain, focus }));
  return NextResponse.json({ ...answer, refused: [...refused, ...answer.refused], query: searchToParams(query).toString() }, { headers: CACHE });
}

/** The lists of records holding one employer's or law firm's page, with how many rows each: what a name opens. */
async function recordListsView(request: Request, p: URLSearchParams): Promise<NextResponse> {
  const family = p.get("family");
  const slug = p.get("slug") ?? "";
  if ((family !== "employer" && family !== "firm") || !PAGE_SLUG_RE.test(slug)) return bad("Name a page to find its records (family=employer or firm, slug=its page)");
  const taken = takeListPage("caseSearch", request, 0, 1);
  if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  const lists = await listsHolding(family, slug);
  // An answer missing a count is asked again, never kept.
  return NextResponse.json({ lists }, { headers: lists.some((l) => l.n === null) ? { "Cache-Control": "no-store" } : CACHE });
}

/** Which days each program's record covers, kept an hour: a record's start moves only when an older file is loaded. */
const COVERS_MS = 3_600_000;
let covers: { at: number; rows: Cover[] } | null = null;
async function coversView(): Promise<NextResponse> {
  if (!covers || Date.now() - covers.at > COVERS_MS) covers = { at: Date.now(), rows: await readCovers(read) };
  return NextResponse.json({ covers: covers.rows }, { headers: CACHE });
}

/** What the filters leave out because only DOL's quarterly files hold it. Unsaid when the files' days can't be read. */
async function fileOnly(query: SearchQuery): Promise<string | null> {
  if (onlyWaiting(query)) return null; // plan.ts says it
  const fresh = await getFreshness().catch(softFail("api/search.fileOnly", null));
  const day = (p: keyof typeof FILE_OF) => fresh?.[FILE_OF[p].dataset]?.asOf?.slice(0, 10) ?? null;
  return fresh ? fileOnlyNote(query, { perm: day("perm"), pwd: day("pwd"), lca: day("lca") }) : null;
}

async function courtNamesView(query: SearchQuery): Promise<NextResponse> {
  const { names, asOf, fy } = await courtNames();
  const words = (query.text ?? "").trim();
  const shown = words
    ? NAME_DIMS.flatMap((dim) =>
        names.filter((n) => n.dim === dim && hasEveryWord(words, [n.name ?? "", courtValueLabel(dim, n.code, n.name)])).slice(0, NAMES_SHOWN),
      )
    : names;
  return NextResponse.json({ names: shown.map(namedValue), asOf, fy }, { headers: CACHE });
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!searchOn()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const p = new URL(request.url).searchParams;
  const view = p.get("view") ?? "list";
  try {
    if (view === "covers") return await coversView();
    if (view === "record-lists") return await recordListsView(request, p);
    const occupationRefused = await readOccupation(p);
    const parsed = parseSearch(p);
    // A name withheld at its owner's request is masked by the read; a view with words or a first letter, and a list
    // sorted by that name, leave its rows out too, so nothing they show says what the name is (plan.ts whereOf).
    let query: SearchQuery = { ...parsed.query, withheld: await withheldForBuiltIndexes(HIDDEN) };
    const refused = [...occupationRefused, ...parsed.refused];
    if (view === "courts") return await courtsView(request, p, query, refused);
    if (view === "court-cases") return await courtCasesView(request, p, query, refused);
    if (view === "court-names") return await courtNamesView(query);
    if (view === "records") return await recordsView(request, p, query, refused);
    if (view === "record-series" || view === "record-compare") return await recordTimeView(request, p, query, refused, view === "record-compare");
    // The courts or a list of records picked alone ask no DOL view: view=courts and view=records read them.
    if (!dolAsked(query) && view !== "compare") {
      const note = query.records.set
        ? `${recordSet(query.records.set)!.label} aren't DOL cases: view=records reads them`
        : "Immigration court decisions aren't DOL cases: view=courts counts them and view=court-cases lists them";
      if (view === "list") {
        return NextResponse.json(
          { rows: [], total: 0, page: query.page, per: query.per, refused: [...refused, note], query: searchToParams(query).toString() },
          { headers: CACHE },
        );
      }
      if (view === "series") return NextResponse.json({ points: [], refused: [...refused, note], query: searchToParams(query).toString() }, { headers: CACHE });
      if (view === "facets") return NextResponse.json({ values: [], refused: [...refused, note] }, { headers: CACHE });
    }
    if (view === "compare" && !dolAsked(query)) return bad("A comparison counts DOL's cases: pick a DOL program to compare");
    // A first letter alone, with no date range, reads every year only where the employer's index counts it; otherwise
    // its list, bars and chips read the last year of the list's date, and say so (plan.ts letterWindow). A comparison
    // bounds its own two periods.
    if (view !== "compare" && letterLed(query)) {
      const windowed = letterWindow(query, await letterIndexBuilt(tablesFor(query)), easternDay());
      query = windowed.query;
      if (windowed.note) refused.push(windowed.note);
    }
    const leftOut = await fileOnly(query);
    if (leftOut) refused.push(leftOut);
    // Before any read: a search of the receipts while their indexes aren't built would scan millions of rows.
    const tables = tablesFor(query);
    const built = await sourced(SOURCE_NAMES[tables[0]!], builtFor(tables));
    if (tables.includes("uscis_receipts") && !receiptsBuilt(built?.uscis_receipts)) return receiptsBeingAdded();
    if (view === "list") {
      const taken = takeListPage("caseSearch", request, (query.page - 1) * query.per, query.per);
      if (!taken.ok) return listPagingRefusal(taken.retryAfter);
      // A wage request's number lists the PERM cases that used it too; the address keeps what was typed.
      const used = await withPermsUsing(query);
      const [answer, updatedAt] = await Promise.all([keptList(used.query, () => searchCases(used.query, read, built)), indexUpdatedAt()]);
      const direct = idOf(query.text) ?? answer.direct;
      // How long each case has held its status, from DOL's live record. A decided PERM row already prints its day.
      const cases = answer.rows.map(caseOf);
      const [since, pay, checked] = await Promise.all([
        statusSinceOf(cases.filter((c) => c.program !== "perm" || !c.decidedOn)),
        // A list can live without it: a failed read leaves the lines off its rows.
        readLcaPay(cases.filter((c) => c.program === "lca").map((c) => c.caseNumber)).catch(softFail("api/search.lcaPay", new Map<string, LcaPay>())),
        getCheckedDays(cases.filter((c) => c.program === "uscis").map((c) => c.caseNumber)).catch(
          softFail("api/search.checkedDays", new Map<string, string>()),
        ),
      ]);
      return NextResponse.json(
        {
          rows: cases.map((c) => ({
            ...c,
            ...since.get(c.caseNumber),
            ...(pay.has(c.caseNumber) ? { lca: pay.get(c.caseNumber) } : {}),
            ...(checked.has(c.caseNumber) ? { checkedOn: checked.get(c.caseNumber) } : {}),
          })),
          updatedAt,
          total: answer.total,
          page: answer.page,
          per: query.per,
          refused: [...refused, ...answer.refused],
          ...(used.linked.length > 0 ? { linked: used.linked } : {}),
          ...(direct ? { direct } : {}),
          query: searchToParams(query).toString(),
        },
        { headers: { ...CACHE, ...robotsFor(query) } },
      );
    }
    if (view === "series") {
      const grain = (p.get("grain") ?? "month") as Grain;
      const lens = (p.get("lens") ?? "filed") as Lens;
      if (!(GRAINS as readonly string[]).includes(grain)) return bad(`"${grain}" isn't a period: day, week, month, quarter, fy or year`);
      if (lens !== "filed" && lens !== "decided") return bad(`"${lens}" isn't a date to count by: filed or decided`);
      const [points, updatedAt] = await Promise.all([seriesOf(query, grainFor(finestOfSearch(tables, lens), grain), lens, read, easternDay()), indexUpdatedAt()]);
      return NextResponse.json(
        { points, updatedAt, refused, query: searchToParams(query).toString() },
        { headers: { ...CACHE, ...robotsFor(query) } },
      );
    }
    if (view === "facets") {
      const field = p.get("field") as FacetField;
      if (!(FACET_FIELDS as readonly string[]).includes(field)) {
        return bad(`"${field ?? ""}" isn't a filter that has counts: ${FACET_FIELDS.join(", ")}`);
      }
      const values = await keptCounts(query, field, () => chipCountsWithin(query, field, countRead, built));
      // Uncounted chips may be a busy minute: kept a minute, so the counts come back once the server is quiet.
      return NextResponse.json({ values, refused }, { headers: { ...(values === null ? SHORT_CACHE : CACHE), ...robotsFor(query) } });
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
      // Dates printed by month (a receipt's) compare only whole months: the newest is the last one that's over.
      const finest = finestOfSearch(tables, preset === "cohort" ? "filed" : lens);
      if (finest === "month" && !MONTH_PRESETS.includes(preset)) return bad("USCIS receipts are dated by month, so they can't be compared over the last 30 days");
      const today = finest === "month" ? shiftPeriod(periodOf(easternDay(), "month"), -1).end : easternDay();
      const [answer, updatedAt] = await Promise.all([
        compareOf(query, { preset, grain: grainFor(finest, grain), lens, focus }, read, today, built),
        indexUpdatedAt(),
      ]);
      return NextResponse.json(
        { ...answer, updatedAt, refused, query: searchToParams(query).toString() },
        { headers: { ...CACHE, ...robotsFor(query) } },
      );
    }
    return bad(`"${view}" isn't a view this search has: list, series, facets, compare, covers, courts, court-cases, court-names, records, record-series or record-compare`);
  } catch (err) {
    if (err instanceof NoTimeView) return bad(err.message);
    if (err instanceof Error && /periods: pick a longer period|hasn't started|comparison these dates|holds no dates/.test(err.message)) return bad(err.message);
    if (err instanceof CaseFileMissing) {
      return NextResponse.json(
        { error: "The immigration court cases are being added: they'll be here once EOIR's file is next loaded. Their counts are here now." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    // The courts' counts arrive with the monthly court load's first run that writes them: said in words until then.
    if (countsMissing(err)) {
      return NextResponse.json(
        { error: "Immigration court decisions are being added to search: they'll be here once the court figures are next loaded." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    // A list of records whose table its loader hasn't built yet: said in words, never "nothing".
    const missingSet = recordsMissing(err);
    if (missingSet) {
      return NextResponse.json(
        { error: `"${missingSet.label}" is being added to search: it'll be here once its figures are next loaded.` },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    // The receipts' counts arrive with their indexes (build_case_index.py --indexes), a moment after the indexes the
    // check above reads: said the same way.
    if (err instanceof Error && /no such table: uscis_receipts(?:_counts|_daily)?\b/.test(err.message)) return receiptsBeingAdded();
    // Named, so a failure here reads apart from a miss in the logs.
    console.error("[search] failed", err);
    const source = (err as { source?: string } | null)?.source;
    // A read that ran for most of its time was a search too broad to finish; one that waited behind others wasn't.
    const slow = view === "list" && (ranPastDeadline(err) ?? 0) >= SLOW_READ_S;
    return NextResponse.json(
      { error: slow ? tooBroadWords(parseSearch(p).query) : source ? `${source} couldn't be read just now, so this search has no answer. Try again in a minute.` : "search unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
