"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleNotchIcon } from "@phosphor-icons/react";
import { IntentLink } from "@/components/ui/intent-link";

import { CaseSearchBox } from "./CaseSearchBox";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { batchParam } from "@/lib/search/numbers";
import { ComparePanel } from "./ComparePanel";
import { CourtCases, CourtViews } from "./CourtCases";
import { CourtDecisions } from "./CourtDecisions";
import { CourtPeriods } from "./CourtPeriods";
import { CourtNameMatches } from "./CourtNameMatches";
import { NAMES_ROOM, RecordNameMatches } from "./RecordNameMatches";
import { RecordPeriods } from "./RecordPeriods";
import { RecordRows } from "./RecordRows";
import { FilterChips } from "./FilterChips";
import { FilterPanel } from "./FilterPanel";
import { FilterSheet } from "./FilterSheet";
import { PageCapNote } from "./PageCapNote";
import { PeriodView } from "./PeriodView";
import { ResultsList } from "./ResultsList";
import { StatusMix } from "./StatusMix";
import { useFacets } from "./useFacets";
import { useSearchAddress } from "./useSearchAddress";
import { useSearchMisses } from "./useSearchMisses";
import type { CompareWire, CourtCasesWire, CourtWire, ListAnswer, RecordWire, SeedAnswer, SeriesAnswer } from "./searchParts";
import { DidYouMean, useNameSuggestions } from "@/components/search/DidYouMean";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { ChoiceRow } from "@/components/ui/choice-row";
import { CopyButton } from "@/components/ui/copy-button";
import { Pagination, PER_PAGE_OPTIONS, useNarrowScreen } from "@/components/ui/pagination";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { afterPaint } from "@/lib/afterPaint";
import { KIND_NOUN } from "@/lib/search/suggestTypes";
import {
  addressOf,
  apiUrl,
  chipsOf,
  DEFAULT_VIEW,
  EXAMPLES,
  readAddress,
  SEARCH_PATH,
  SORT_LABEL,
  targetFor,
  type SearchView,
} from "@/lib/search/address";
import { presetQuery, scopeMissing, withScope, type SearchPreset } from "@/lib/search/presets";
import { MERGED_PAGE_MAX } from "@/lib/search/engine";
import { finestOfSearch, sortsFor, tablesFor } from "@/lib/search/plan";
import { picksCases, PICK_FIRST } from "@/lib/search/courtCases";
import { COURTS_PROGRAM, EMPTY_COURT, type NameDim } from "@/lib/search/courts";
import { pageRecords, recordSet } from "@/lib/search/records";
import { dolAsked, keepSortFitting, PAGE_MAX, PROGRAMS, type SearchQuery, type Sort, type StatusGroup } from "@/lib/search/query";
import { DEFAULT_WINDOW_DAYS, type Period } from "@/lib/search/periods";
import { MONTH_PRESETS, PRESETS } from "@/lib/search/compare";
import { grainFor, grainsFor } from "@/lib/search/recordTime";
import { tooBroadWords } from "@/lib/search/tooBroad";
import { dayFromNumber, dayNumber, easternDay } from "@/lib/time";
import { FoldCaret } from "@/components/data/Fold";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * The master search (U1, Dec 2026): every DOL case we hold, any filter alone or together, any sort, as a list or as
 * bars by period with a comparison, every choice held in the address so any search can be shared.
 *
 * First things first: the box, then the answer (how many cases match and where they stand), the filters on it as
 * chips, then the list or the bars. On a wide screen the filters stand beside the answer and apply at once; on a
 * phone they open in a sheet that applies them together. A case number or receipt typed, or carried in a link, opens
 * that case's own page. Each part reads one view of /api/search (src/app/api/search/route.ts).
 *
 * ONE ENGINE FOR EVERY LIST (Dec 9 2026). A page whose list is a preset of this search (/perm-cases, the wage request,
 * LCA and seasonal boards, a filing month's page) passes its preset (src/lib/search/presets.ts): an old link to it keeps
 * the page's program, written into the address on arrival so its chips can come off. A board puts its own figures
 * `between` the box and the list, so the page reads box, overview, list; the list then carries the board's anchor
 * (`listId`). `seed` is the first page the server read, drawn before the browser's own answer; `paused` is the page with
 * the route switched off: the box still opens a case number, and the list's place says so.
 */

/** An answer starting lower than this share of the screen after a search is brought up to its top. */
const LOW_ON_SCREEN = 0.7;

/** The bars a day or week view draws when the search names no range for its date: a screen's worth, never 1,000. */

/** The search the bars read: a day or week view without its own range gets the last few months or two years. */
function seriesQuery(q: SearchQuery, view: SearchView, today: string): { query: SearchQuery; note?: string } {
  const days = DEFAULT_WINDOW_DAYS[view.grain];
  const [from, to] = view.lens === "filed" ? [q.filedFrom, q.filedTo] : [q.decidedFrom, q.decidedTo];
  if (!days || from || to) return { query: q };
  const start = dayFromNumber(dayNumber(today) - days + 1);
  const window = view.lens === "filed" ? { filedFrom: start } : { decidedFrom: start };
  return {
    query: { ...q, ...window },
    note: `The last ${view.grain === "day" ? "90 days" : "two years"}. Set a ${view.lens === "filed" ? "filing" : "decision"} range in the filters to see others.`,
  };
}

/**
 * The search with a line typed in its box: two or more case numbers become the list (the receipts and mistyped pieces
 * carried along, so the address names each one it leaves out), and anything else the words.
 */
export function withTyped(q: SearchQuery, line: string): SearchQuery {
  const listed = batchParam(line);
  return listed ? { ...q, text: null, numbers: listed.split(","), page: 1 } : { ...q, text: line || null, page: 1 };
}

/**
 * On a fresh load the server draws the empty search, and the address's own is read only once the page runs: the
 * overview and the examples an empty search shows would be drawn, then taken away under the reader. This marks the
 * search's own box, before the first paint, when the address narrows it (the keys that only sort or page it, and a
 * link's tracking, don't). It says "words" when the address holds words that may name an employer or a law firm, whose
 * box then has its room from the first paint; a case number opens its own page, and the courts alone or a list of records
 * (picked in `programs` too) show no such box.
 */
const PICKED = `(?:${[...PROGRAMS, COURTS_PROGRAM].join("|")})`;
const SHOWS_NAMES = String.raw`(?!${COURTS_PROGRAM}(?:&|$))${PICKED}(?:(?:,|%2C)${PICKED})*(?:&|$)`;
const ARRIVED_SEARCHING = String.raw`if(/[?&](?!(?:sort|order|page|per|view|grain|lens|compare|focus|fbclid|gclid|msclkid|utm_\w+)=)[^=&]+=[^&]/.test(location.search))document.currentScript.parentNode.setAttribute("data-arrived",/[?&](?:q|text)=(?![^&]*\d{5})[^&]{2}/.test(location.search)&&!/[?&]programs=(?!${SHOWS_NAMES})/.test(location.search)?"words":"")`;

/** Left out of an arrival whose address already searches, as it will be once that address is read. */
const UNTIL_READ = "[[data-arrived]_&]:hidden";

const MODE_OPTIONS: { value: SearchView["mode"]; label: string }[] = [
  { value: "list", label: "List" },
  { value: "period", label: "Bars by period" },
];

/** The ready-made searches in the open; the rest wait behind one line. */
const OPEN_EXAMPLES = 2;

/** List or bars, for a part of the search that has no DOL cases' switch above it. */
function ModeSwitch({ view, onView }: { view: SearchView; onView: (next: SearchView) => void }) {
  return (
    <div className="mb-6 border-b-2 border-foreground pb-4">
      <ChoiceRow<SearchView["mode"]> label="Show as" options={MODE_OPTIONS} value={view.mode} onChange={(mode) => onView({ ...view, mode })} />
    </div>
  );
}

export function MasterSearch({
  socNames = {},
  preset,
  afterBox,
  overview,
  between,
  listId,
  listTitle,
  label,
  note,
  noteMore,
  examples,
  path = SEARCH_PATH,
  emptyNote,
  paused = false,
  seed,
  inColumn = false,
  openSections,
  own,
}: {
  /** Shown right under the box and its filters: how fresh the search is. */
  afterBox?: ReactNode;
  /** What the search reaches, right under the box until something is searched. */
  overview?: ReactNode;
  /** Occupation names by job code, for the occupation filter and its chip. */
  socNames?: Record<string, string>;
  /** A page whose list is a preset of this search: what it's about, and what a bare address opens. */
  preset?: SearchPreset;
  /** The page's own figures and pictures, drawn after the box and before the filters and the list. */
  between?: ReactNode;
  /** The list's anchor, which the page's chapter bar and its old links name ("browse"). */
  listId?: string;
  /** The list's heading, where the page names it. */
  listTitle?: string;
  /** The box's label and the line under it, in the page's own words. */
  label?: string;
  note?: string;
  noteMore?: string;
  /** The examples the empty box goes through, where the page searches something other than employers and cases. */
  examples?: readonly string[];
  /** The page the search is on: its box sends there before the page's code loads. */
  path?: string;
  /** Said under "No case matches this search", in the page's words: where its cases come from. */
  emptyNote?: ReactNode;
  /** The route is switched off: nothing is asked, and the list's place says so. */
  paused?: boolean;
  /** The page's first page of cases and its counts, read by the server, drawn until the browser's own answer arrives. */
  seed?: SeedAnswer | null;
  /** A narrow page (a filing month's, in its fold): one column, the filters opened from their buttons at every width. */
  inColumn?: boolean;
  /** How many filters keep a button of their own; the rest wait behind the sheet's button. */
  openSections?: number;
  /**
   * The page is about something else (RecordsHere): the search this one starts from, as an address ("?programs=..."). It
   * stays out of the page's address, and is shared as the main search's.
   */
  own?: string;
}) {
  const address = useSearchAddress(own);
  const { view, refused: addressRefused, carried, ready, go, perChosen } = address;
  const bare = addressOf(address.query, DEFAULT_VIEW) === "";
  // Once the reader changes the search here, the address is theirs: the page's scope fills only an arrival's.
  const [touched, setTouched] = useState(false);
  const query = useMemo(
    () => (bare ? presetQuery(address.query, preset, true) : touched ? address.query : presetQuery(address.query, preset, false)),
    [address.query, preset, bare, touched],
  );
  // An arrival whose address leaves the page's scope out (an old link to the page) gets it written in, in place.
  useEffect(() => {
    if (!ready || touched || bare || !scopeMissing(address.query, preset?.scope)) return;
    go(withScope(address.query, preset?.scope), view, { replace: true });
  }, [ready, touched, bare, preset, address.query, go, view]);
  const narrow = useNarrowScreen();
  const today = ready ? easternDay() : "";
  const top = useRef<HTMLDivElement>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const per = perChosen ? query.per : narrow ? 10 : 25;
  const asked: SearchQuery = { ...query, per };
  const target = ready ? targetFor(query.text ?? "") : null;
  const live = ready && !target && !paused;
  // DOL's cases, the immigration courts' decisions, a list of records, or several (src/lib/search/courts.ts,
  // records.ts): each part asks only its own.
  const dol = dolAsked(query);
  const courts = query.court.on;
  const recordList = recordSet(query.records.set);

  // A case number or receipt in a link opens its own page, as one typed does.
  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);

  // The server's first page stands for the page's own search until the browser's answer arrives, and is that answer
  // when it was read at the same page size.
  const seeded = seed && bare && query.page === 1 ? seed : undefined;
  const listAsked = live && dol && view.mode === "list" && !(seeded && seeded.per === per);
  const list = usePublicQuery<ListAnswer>(listAsked ? apiUrl("list", asked, {}, carried) : "skip");
  const counts = useFacets(query, carried, live && dol, seeded?.facets);
  // Dates that go no finer than a month (a receipt's filing) count by month or more.
  const tables = useMemo(() => tablesFor(query), [query]);
  const finest = finestOfSearch(tables, view.lens);
  const grain = grainFor(finest, view.grain);
  const receipts = !tables.includes("uscis_receipts") ? null : tables.length === 1 ? ("only" as const) : ("some" as const);
  const series = today ? seriesQuery(query, { ...view, grain }, today) : null;
  const bars = usePublicQuery<SeriesAnswer>(
    live && dol && view.mode === "period" && series ? apiUrl("series", series.query, { grain, lens: view.lens }, carried) : "skip",
  );
  // The court cases one by one, once something narrows them: until then the counts stay, with what to pick.
  const caseKind = courts ? query.court.cases.kind : null;
  // The bars read their own counts, so neither the decisions nor the cases are read behind them.
  const casesAsked = live && view.mode === "list" && caseKind !== null && (picksCases(query.court) || !!query.text);
  const caseAnswer = usePublicQuery<CourtCasesWire>(casesAsked ? apiUrl("court-cases", asked) : "skip");
  const casesListed = casesAsked && !caseAnswer.data?.needs;
  const courtAnswer = usePublicQuery<CourtWire>(live && view.mode === "list" && courts && !casesListed ? apiUrl("courts", asked) : "skip");
  const courtShown = courtAnswer.data ?? courtAnswer.previous;
  const casesShown = caseAnswer.data ?? caseAnswer.previous;
  // A list with dates shows as bars too, when the search does; its own rows are read only for the list.
  const recordBars = view.mode === "period" && !!recordList?.time;
  const recordAnswer = usePublicQuery<RecordWire>(live && recordList && !recordBars ? apiUrl("records", asked) : "skip");
  // A picked page's name, kept as it's picked from a name under the box (the chip says it, not its slug), or read off a
  // row of its own on the page.
  const [pageNames, setPageNames] = useState<Record<string, string>>({});
  const recordShown = recordAnswer.data ?? recordAnswer.previous;
  const pagesOnRows = useMemo(() => {
    const out: Record<string, string> = {};
    if (!recordList?.link || !recordShown || recordShown.group.length) return out;
    for (const r of recordShown.rows) {
      const slug = r.values[recordList.link.slug];
      const name = r.values[recordList.title];
      if (typeof slug === "string" && typeof name === "string" && name) out[slug] = name;
    }
    return out;
  }, [recordList, recordShown]);
  const compare = usePublicQuery<CompareWire>(
    live && dol && view.mode === "period" && view.compare
      ? apiUrl("compare", query, { preset: view.compare, grain: view.grain, lens: view.lens, ...(view.focus ? { focus: view.focus } : {}) }, carried)
      : "skip",
  );

  // A search that failed or matched nothing is counted once, by its shape alone.
  useSearchMisses(query, "cases", listAsked, list, list.data?.total);
  useSearchMisses(query, "courts", live && courts, casesListed ? caseAnswer : courtAnswer, casesListed ? caseAnswer.data?.total : courtAnswer.data?.groups);
  useSearchMisses(query, "records", live && recordList !== null, recordAnswer, recordAnswer.data?.groups);

  const answer = list.data || (list.failed ? undefined : list.previous || seeded);
  // An occupation an old link named by its page comes back as its job code: the address takes the code.
  useEffect(() => {
    if (!list.data || !carried.has("occupation")) return;
    go({ ...readAddress(new URLSearchParams(list.data.query)).query, per: address.query.per }, view, { replace: true });
  }, [list.data, carried, go, view, address.query.per]);

  const show = (next: SearchQuery, nextView: SearchView = view) => {
    setTouched(true);
    go(keepSortFitting(query, next), nextView);
  };
  const names = useMemo(() => {
    const rows = answer?.rows ?? [];
    type Row = (typeof rows)[number];
    // A picked employer's or firm's name, from a row of theirs on this page; the slug stands in until one shows.
    const byRow = (slugs: readonly string[], slugOf: (r: Row) => string | null, nameOf: (r: Row) => string | null) => {
      const out: Record<string, string> = {};
      for (const slug of slugs) {
        const row = rows.find((r) => slugOf(r) === slug);
        const name = row ? nameOf(row) : null;
        if (name) out[slug] = name;
      }
      return out;
    };
    // The courts' picked values by name, from the courts' answers (each names every value it was asked to pick).
    const courtNames: Partial<Record<NameDim, Record<string, string>>> = {};
    for (const n of [...(courtShown?.names ?? []), ...(casesShown?.names ?? [])]) (courtNames[n.dim] ??= {})[n.code] = n.label;
    return {
      employers: byRow(query.employers, (r) => r.employerSlug, (r) => r.employer),
      firms: byRow(query.firms, (r) => r.firmSlug, (r) => r.firm),
      socs: Object.fromEntries(query.socs.flatMap((c) => (socNames[c] ? [[c, socNames[c]!]] : []))),
      courts: courtNames,
      pages: { ...pagesOnRows, ...pageNames },
    };
  }, [answer, query.employers, query.firms, query.socs, socNames, courtShown, casesShown, pageNames, pagesOnRows]);
  // The email alert follows one employer: offered when exactly one is picked.
  const oneEmployer = query.employers.length === 1 ? query.employers[0]! : null;
  const addTo = (list: readonly string[], v: string) => (list.includes(v) ? [...list] : [...list, v]);

  const total = view.mode === "list" ? (answer?.total ?? null) : counts.total;
  const groupCounts = Object.fromEntries((counts.facets.status_group ?? []).map((v) => [v.value, v.n])) as Partial<Record<StatusGroup, number>>;
  const chipCounts: Record<string, number> = {};
  for (const v of counts.facets.program ?? []) chipCounts[`program:${v.value}`] = v.n;
  for (const v of counts.facets.status_group ?? []) chipCounts[`group:${v.value}`] = v.n;
  // What the search left out, said once: the address's, DOL's list's, the court counts' (courts.ts planCourts) and the
  // list of records' (records.ts planRecords).
  const refused = [
    ...new Set([
      ...addressRefused,
      ...(answer?.refused ?? []),
      ...((casesListed ? casesShown : courtShown)?.refused ?? []),
      ...((recordAnswer.data ?? recordAnswer.previous)?.refused ?? []),
    ]),
  ];
  const searched = chipsOf(query, {}).length > 0;
  const merged = tables.length > 1;
  // A search listing the USCIS receipts our sample checked is kept out of search engines (the Privacy Policy's "Our
  // sample of USCIS cases"), here as on the server's answer (next.config.ts and /api/search). So is a list of court cases.
  const readsReceipts = tables.includes("uscis_receipts");
  const pageCount = Math.max(1, Math.min(Math.ceil((answer?.total ?? 0) / per), merged ? MERGED_PAGE_MAX : PAGE_MAX));
  const words = query.text && !target ? query.text : "";
  const suggest = useNameSuggestions("all", words, live && list.data?.total === 0 && words.length >= 2);
  // The list's rows, or the bars, are still being asked for.
  const pending = live && ((listAsked && !list.data && !list.failed) || (view.mode === "period" && !bars.data && !bars.failed));
  const marked = compare.data
    ? { base: compare.data.base.period.start, against: compare.data.against.period.start }
    : null;
  const shareUrl = ready ? `${window.location.origin}${own === undefined ? window.location.pathname : SEARCH_PATH}${addressOf(query, view)}` : "";
  // A page scoped to one program offers the same search across every program (the scope's visa class goes with it).
  const scope = preset?.scope;
  const everyProgram = scope?.programs
    ? `${SEARCH_PATH}${addressOf(
        { ...query, programs: [], visas: scope.visas && query.visas.join() === scope.visas.join() ? [] : query.visas, page: 1 },
        view,
      )}`
    : null;
  const listScroll = between ? listTop : top;

  if (target) {
    return (
      <p role="status" className="mt-8 text-lg">
        Opening {query.text}…
      </p>
    );
  }

  // One court's, judge's or nationality's decisions, year by year.
  const decisionsOf = (dim: NameDim, code: string): SearchQuery => ({
    ...query,
    text: null,
    page: 1,
    court: { ...EMPTY_COURT, on: true, group: ["fy"], sort: { key: "fy", dir: "desc" }, filters: { ...EMPTY_COURT.filters, [dim]: [code] } },
  });
  // One court's, judge's or nationality's cases, in the list on screen.
  const casesAt = (dim: NameDim, code: string): SearchQuery => ({
    ...query,
    text: null,
    page: 1,
    court: { ...query.court, filters: { ...query.court.filters, [dim]: [code] } },
  });
  const box = (
    <CaseSearchBox
      value={query.text ?? ""}
      onSearch={(w) =>
        // The press is drawn first: the search redraws the filters, the counts and the list.
        afterPaint(() => {
          show(withTyped(query, w));
          // The answer comes into view when it's further down: past the page's own figures, or under a phone's filter buttons.
          afterPaint(() => {
            const list = listTop.current;
            if (list && (between || list.getBoundingClientRect().top > window.innerHeight * LOW_ON_SCREEN)) list.scrollIntoView?.({ block: "start" });
          });
        })
      }
      className="mt-6 sm:mt-8"
      label={label}
      note={note}
      noteMore={noteMore}
      examples={examples}
      action={path}
      onCourtName={
        courts && !dol
          ? (dim, code) => {
              show(caseKind ? casesAt(dim, code) : decisionsOf(dim, code));
              listTop.current?.scrollIntoView?.({ block: "start" });
            }
          : undefined
      }
    />
  );
  // Every way to narrow and order the cases, on a phone's first screen; the wide screen has its panel. On a page with
  // its own figures between, it heads the list instead.
  const sheet = (
    <FilterSheet query={query} carried={carried} onApply={(q) => show(q)} socNames={socNames} names={names} quick={courts && !dol ? "wide" : true} openSections={openSections} className={cn("mt-4", !inColumn && "lg:hidden")} />
  );
  const courtViews = <CourtViews ask={query.court} onChange={(court) => show({ ...query, court, page: 1 })} />;
  const heading = listTitle ? <h2 className={SECTION_TITLE}>{keepWhole(listTitle)}</h2> : null;

  if (paused) {
    return (
      <div ref={top} className="scroll-mt-24">
        {box}{" "}
        {overview}{" "}
        {afterBox}{" "}
        {between}{" "}
        <div ref={listTop} id={listId} className="mt-10 scroll-mt-24">
          {heading}{" "}
          <div role="status" className={cn("bg-tint p-4 sm:p-6", heading && "mt-4")}>
            <p className="text-lg font-semibold">The list of cases is paused just now.</p>{" "}
            <p className="mt-1 text-base">
              A case number typed in the box above still opens its case.
              {path !== SEARCH_PATH ? (
                <>
                  {" "}
                  <IntentLink href={SEARCH_PATH} className="link">
                    Search every case
                  </IntentLink>{" "}
                  lists every program&apos;s cases once the list is back.
                </>
              ) : null}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /** Ready-made searches, each a link that runs in place. */
  const exampleList = (list: typeof EXAMPLES) => (
    <ul className="mt-2 flex flex-wrap gap-2">
      {list.map((e) => (
        <li key={e.href}>
          <IntentLink
            href={e.href}
            onClick={(ev) => {
              ev.preventDefault();
              const next = readAddress(new URLSearchParams(e.href.split("?")[1] ?? ""));
              show(next.query, next.view);
            }}
            className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {keepWhole(e.label)}
          </IntentLink>{" "}
        </li>
      ))}
    </ul>
  );

  return (
    <div ref={top} className="scroll-mt-24" data-read={ready || undefined} data-search-waiting={pending || undefined} suppressHydrationWarning>
      {!ready && !preset ? <script dangerouslySetInnerHTML={{ __html: ARRIVED_SEARCHING }} /> : null}
      {readsReceipts || caseKind ? <meta name="robots" content="noindex, follow" /> : null}
      {box}{" "}
      {between ? null : sheet}{" "}
      {!searched && !preset ? <div className={cn(!ready && UNTIL_READ)}>{overview}</div> : null}{" "}
      {afterBox}{" "}
      {!searched && !preset ? (
        <div className={cn("mt-4", !ready && UNTIL_READ)}>
          <p className="text-sm font-semibold">Or start from one of these</p>{" "}
          {exampleList(EXAMPLES.slice(0, OPEN_EXAMPLES))}{" "}
          <details className="mt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              <FoldCaret />{" "}
              <span>{`${EXAMPLES.length - OPEN_EXAMPLES} more ways to start`}</span>
            </summary>{" "}
            {exampleList(EXAMPLES.slice(OPEN_EXAMPLES))}
          </details>
        </div>
      ) : null}{" "}
      {between}{" "}
      <div ref={listTop} id={listId} className={cn(between && "mt-10", "scroll-mt-24")}>
      {heading}{" "}
      {between ? sheet : null}{" "}
      <div className={cn(heading || between ? "mt-6" : "mt-10", "grid grid-cols-1 gap-8 [&>*]:min-w-0", !inColumn && "lg:grid-cols-[14rem_minmax(0,1fr)]")}>
        {inColumn ? null : (
        <aside aria-labelledby="filters-heading" className="hidden lg:block">
          {/* The filters stay in view beside the rows and scroll on their own: many programs' worth of them ran thousands
              of pixels past the results. The padding keeps a focus ring inside the box, and the second top clears the
              "On this page" bar where a page has one. */}
          <div data-filters-box className="sticky top-[calc(var(--site-header-h)_+_0.5rem)] -m-1 max-h-[calc(100dvh_-_var(--site-header-h)_-_var(--bottom-bar-h,0px)_-_1rem)] overflow-y-auto overscroll-contain p-1 [html:has(.chapter-ground)_&]:top-[calc(var(--site-header-h)_+_60px_+_0.5rem)] [html:has(.chapter-ground)_&]:max-h-[calc(100dvh_-_var(--site-header-h)_-_var(--bottom-bar-h,0px)_-_60px_-_1rem)]">
          <a href="#matching-cases" className="sr-only focus:not-sr-only focus:mb-3 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-card focus:px-3 focus:underline">
            Skip the filters to the cases
          </a>{" "}
          <h2 id="filters-heading" className={SECTION_TITLE}>
            Filters
          </h2>{" "}
          <div className="mt-4">
            <FilterPanel query={query} onChange={(q) => show(q)} facets={counts.facets} onNeed={counts.need} socNames={socNames} names={names} idPrefix="side" />
          </div>
          </div>
        </aside>
        )}{" "}
        <div>
          <h2 id="matching-cases" tabIndex={-1} className="sr-only">{dol ? "Matching cases" : courts && !casesListed ? "Matching decisions" : courts ? "Matching cases" : "Matching rows"}</h2>{" "}
          {dol ? (
          <StatusMix
            total={total}
            counts={counts.facets.status_group ? groupCounts : null}
            picked={query.groups}
            onToggle={(g) =>
              show({ ...query, groups: query.groups.includes(g) ? query.groups.filter((x) => x !== g) : [...query.groups, g], page: 1 })
            }
            busy={!counts.settled && !counts.failed}
            updatedAt={answer?.updatedAt ?? null}
            programs={query.programs}
          />
          ) : null}{" "}
          {/* A line's room for the chips the address names, until it's read. */}
          <div className={cn(dol && "mt-5", "flex flex-wrap items-center gap-2", !ready && "[[data-arrived]_&]:min-h-11")}>
            <FilterChips query={query} names={names} counts={chipCounts} counting={live && dol && !counts.settled && !counts.failed} onChange={(q) => show(q)} />
          </div>{" "}
          {/* Words that name an immigration court, a judge or a nationality: its page, or its decisions in this search. A
              search of the court decisions offers these and no employer, which its rows never name. */}
          {(dol || courts) && words.length >= 2 ? (
            <CourtNameMatches
              words={words}
              nationalities={courts}
              onPick={(dim, code) => show(decisionsOf(dim, code))}
            />
          ) : null}{" "}
          {/* Words that name an employer or a law firm: its page, its DOL cases (one press narrows to it, which is what
              an employer's email alert follows) and its rows in each list of records. */}
          {!ready && !preset ? <Skeleton className={cn(NAMES_ROOM, "hidden [[data-arrived=words]_&]:block")} /> : null}{" "}
          {live && !recordList && dol && words.length >= 2 ? (
            <RecordNameMatches
              words={words}
              casesOn={dol && query.employers.length === 0 && query.firms.length === 0}
              onCases={(kind, slug) =>
                show({
                  ...query,
                  text: null,
                  page: 1,
                  ...(kind === "employer" ? { employers: addTo(query.employers, slug) } : { firms: addTo(query.firms, slug) }),
                })
              }
              onRows={(setKey, slug, name) => {
                setPageNames((n) => (n[slug] === name ? n : { ...n, [slug]: name }));
                // The rows alone, unless DOL programs are picked: then that employer's or firm's cases stay beside them.
                const firm = recordSet(setKey)?.family === "firm";
                show({
                  ...query,
                  text: null,
                  page: 1,
                  records: pageRecords(setKey, slug),
                  ...(query.programs.length ? (firm ? { firms: addTo(query.firms, slug) } : { employers: addTo(query.employers, slug) }) : {}),
                });
              }}
            />
          ) : null}{" "}
          {dol && view.mode === "list" && answer?.linked?.length ? (
            <p className="mt-4 bg-tint p-4 text-sm">{`${answer.linked.join(". ")}.`}</p>
          ) : null}{" "}
          {refused.length > 0 ? (
            <ul className="mt-4 space-y-1 bg-tint p-4 text-sm" aria-label="What this search left out">
              {refused.map((r) => (
                <li key={r}>{r}.</li>
              ))}
            </ul>
          ) : null}{" "}
          {dol ? (
          <>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-foreground pb-4">
            <ChoiceRow<SearchView["mode"]> label="Show as" options={MODE_OPTIONS} value={view.mode} onChange={(mode) => show(query, { ...view, mode })} />{" "}
            <div className="flex min-w-0 max-w-full flex-wrap items-end gap-3">
              {view.mode === "list" ? (
                <label className="block min-w-0 max-w-full text-sm font-semibold">
                  Sort{" "}
                  <select
                    value={query.sort}
                    onChange={(e) => show({ ...query, sort: e.target.value as Sort, page: 1 })}
                    className={`mt-1 block max-w-full ${FIELD_BOX}`}
                  >
                    {sortsFor(query).map((s) => (
                      <option key={s} value={s}>
                        {SORT_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>{" "}
          <p role="status" className="mt-2 flex min-h-6 items-center gap-2 text-sm text-soft">
            {pending ? (
              <>
                <CircleNotchIcon size={14} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />{" "}
                <span>Updating…</span>
              </>
            ) : null}
          </p>{" "}
          {view.mode === "list" ? (
            <div className="mt-2">
              {list.failed && !answer ? (
                <div role="alert" className="bg-tint p-4 text-base">
                  {/* The page stops waiting before the server does, so a search too broad to finish mostly ends here. */}
                  <p>{list.failure?.kind === "timeout" ? tooBroadWords(query) : (list.failure?.message ?? "The search couldn't be answered just now.")}</p>{" "}
                  <button type="button" onClick={list.retry} className="link mt-2 min-h-11">
                    Try again
                  </button>
                </div>
              ) : answer && answer.total === 0 ? (
                <div className="bg-tint p-4 sm:p-6">
                  <p className="text-lg font-semibold">No case matches this search.</p>{" "}
                  <p className="mt-1 text-base">Take a filter off above, or widen a date range.</p>{" "}
                  {emptyNote ? <div className="mt-2 max-w-2xl text-base leading-relaxed text-soft">{emptyNote}</div> : null}{" "}
                  <DidYouMean
                    className="mt-3"
                    loading={suggest.loading}
                    suggestions={suggest.suggestions.map((s) => ({
                      label: s.name,
                      note: KIND_NOUN[s.kind],
                      onPick: () =>
                        show({
                          ...query,
                          text: null,
                          page: 1,
                          ...(s.kind === "employer"
                            ? { employers: addTo(query.employers, s.slug) }
                            : s.kind === "attorney"
                              ? { firms: addTo(query.firms, s.slug) }
                              : { text: s.name }),
                        }),
                    }))}
                  />
                </div>
              ) : (
                <>
                  <ResultsList
                    rows={answer?.rows ?? []}
                    sort={query.sort}
                    onSort={(sort) => show({ ...query, sort, page: 1 })}
                    busy={!list.data && (!answer || answer !== seeded)}
                    socNames={socNames}
                    per={per}
                    // The server's page is the wide screen's: a phone shows its own ten until its page arrives.
                    phoneMax={answer === seeded && !perChosen ? 10 : undefined}
                  />{" "}
                  <div data-after-rows>
                  {answer ? (
                    <Pagination
                      className="mt-6"
                      page={Math.min(query.page, pageCount)}
                      pageCount={pageCount}
                      onPage={(page) => show({ ...query, page })}
                      total={answer.total}
                      perPage={per}
                      noun="cases"
                      label="Pages of cases"
                      scrollTo={listScroll}
                      per={{ per, options: PER_PAGE_OPTIONS, setPer: (n) => show({ ...query, per: n, page: 1 }) }}
                    />
                  ) : null}
                  {merged && answer && Math.ceil(answer.total / per) > MERGED_PAGE_MAX ? (
                    <p className="mt-3 text-center text-sm text-soft">
                      A search across every program pages to page {MERGED_PAGE_MAX}. Pick a program, a date range or another sort
                      to reach the rest.
                    </p>
                  ) : answer && !merged ? (
                    <PageCapNote total={answer.total} per={per} />
                  ) : null}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="mt-6">
              <PeriodView
                grain={grain}
                grains={grainsFor(finest)}
                receipts={receipts}
                programs={query.programs}
                points={bars.data?.points}
                failed={bars.failed}
                view={view}
                onView={(v) => show(query, v)}
                onPick={(p: Period) => {
                  const narrowed = view.lens === "filed" ? { filedFrom: p.start, filedTo: p.end } : { decidedFrom: p.start, decidedTo: p.end };
                  show({ ...query, ...narrowed, page: 1 }, { ...view, mode: "list" });
                }}
                note={series?.note}
                marked={marked}
              />{" "}
              <ComparePanel presets={finest === "month" ? MONTH_PRESETS : PRESETS} programs={query.programs} view={view} onView={(v) => show(query, v)} points={bars.data?.points} answer={compare.data} failed={compare.failed} />
            </div>
          )}
          </>
          ) : null}{" "}
          {/* The immigration courts' decisions: in the list's place when they're picked alone, after DOL's cases when
              both are. */}
          {courts ? (
            <div className={cn(dol ? "mt-12 border-t-2 border-foreground pt-8" : "mt-6")}>
              {!dol ? <ModeSwitch view={view} onView={(v) => show(query, v)} /> : null}{" "}
              {view.mode === "period" ? (
                <CourtPeriods
                  query={query}
                  view={view}
                  onChange={show}
                  heading={dol ? <p className="mt-1 text-base text-soft">Beside the DOL cases above.</p> : undefined}
                />
              ) : caseKind && casesListed ? (
                <CourtCases
                  kind={caseKind}
                  query={query}
                  answer={caseAnswer.data ?? (caseAnswer.failed ? undefined : caseAnswer.previous)}
                  busy={!caseAnswer.data && !caseAnswer.failed}
                  failure={caseAnswer.failed ? (caseAnswer.failure?.message ?? "The court cases couldn't be read just now.") : null}
                  onRetry={caseAnswer.retry}
                  onChange={(q) => show(q)}
                  per={per}
                  heading={dol ? <p className="mt-1 text-base text-soft">From EOIR&apos;s own monthly case file, beside the DOL cases above.</p> : undefined}
                  views={courtViews}
                  scrollTo={listScroll}
                />
              ) : (
                <CourtDecisions
                  query={query}
                  answer={courtAnswer.data ?? (courtAnswer.failed ? undefined : courtAnswer.previous)}
                  busy={!courtAnswer.data && !courtAnswer.failed}
                  failure={courtAnswer.failed ? (courtAnswer.failure?.message ?? "The court decisions couldn't be counted just now.") : null}
                  onRetry={courtAnswer.retry}
                  onChange={(q) => show(q)}
                  per={per}
                  heading={dol ? <p className="mt-1 text-base text-soft">Counted from EOIR&apos;s own monthly case file, beside the DOL cases above.</p> : undefined}
                  views={
                    <>
                      {courtViews}{" "}
                      {caseKind ? (
                        <p role="status" className="mt-4 bg-tint p-4 text-base font-semibold">
                          {`${PICK_FIRST} Until then, here are the decisions counted.`}
                        </p>
                      ) : null}
                    </>
                  }
                  scrollTo={listScroll}
                />
              )}
            </div>
          ) : null}{" "}
          {/* A list of records: in the list's place when it's picked alone, after the cases and decisions otherwise. */}
          {recordList ? (
            <div className={cn(dol || courts ? "mt-12 border-t-2 border-foreground pt-8" : "mt-6")}>
              {recordList.time && !dol && !courts ? <ModeSwitch view={view} onView={(v) => show(query, v)} /> : null}{" "}
              {recordBars ? (
                <RecordPeriods
                  set={recordList}
                  query={query}
                  view={view}
                  onChange={show}
                  heading={dol || courts ? <p className="mt-1 text-base text-soft">{`Beside the ${dol ? "DOL cases" : "court decisions"} above.`}</p> : undefined}
                />
              ) : (
              <RecordRows
                set={recordList}
                query={query}
                answer={recordAnswer.data ?? (recordAnswer.failed ? undefined : recordAnswer.previous)}
                busy={!recordAnswer.data && !recordAnswer.failed}
                failure={recordAnswer.failed ? (recordAnswer.failure?.message ?? `${recordList.label} couldn't be read just now.`) : null}
                onRetry={recordAnswer.retry}
                onChange={(q) => show(q)}
                per={per}
                heading={dol || courts ? <p className="mt-1 text-base text-soft">{`Beside the ${dol ? "DOL cases" : "court decisions"} above.`}</p> : undefined}
                scrollTo={listScroll}
              />
              )}
            </div>
          ) : null}{" "}
          {/* The next step after an answer: keep it (a link that reopens exactly this search) and, for one employer,
              follow it by email. */}
          <div data-after-rows>
          <div className="mt-10 flex flex-wrap items-center gap-3 border-t-2 border-border pt-6">
            <p className="text-base font-semibold">Keep this search</p>{" "}
            {shareUrl ? <CopyButton text={shareUrl} label="Copy its link" /> : null}
          </div>{" "}
          {everyProgram ? (
            <p className="mt-4 text-base leading-relaxed text-soft">
              Looking for everything one employer has filed?{" "}
              <IntentLink href={everyProgram} className="link">
                Search every DOL program at once
              </IntentLink>{" "}
              {keepWhole("for the PERM, the wage request, the LCA and any H-2A, H-2B or CW-1 filing side by side.")}
            </p>
          ) : null}{" "}
          {oneEmployer ? (
            <details className="group/fold mt-6 border-l-4 border-primary bg-tint p-4 sm:p-6">
              <summary className="flex min-h-11 cursor-pointer items-center font-heading text-lg font-bold gap-1.5">
                Get an email when cases at {names.employers[oneEmployer] ?? "this employer"} move
                {" "}
                <FoldCaret />
              </summary>{" "}
              <div className="mt-4 max-w-xl">
                <EmployerFollowForm slug={oneEmployer} source="case-search" />
              </div>
            </details>
          ) : null}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
