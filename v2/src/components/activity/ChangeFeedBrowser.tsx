"use client";

import { Fragment, useEffect, useId, useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { DidYouMean } from "@/components/search/DidYouMean";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { nextSort, sortRows, type SortState } from "@/lib/tableSort";
import { CHANGE_PROGRAMS, PROGRAM_LABEL, isChangeProgram, type ChangeProgram } from "@/lib/changeProgram";
import { formatInt } from "@/lib/format";
import { easternDay } from "@/lib/time";
import { longDate as monthsLongDate, shortDate, weekdayName } from "@convex/lib/months";
import { prettyStatus } from "@/lib/statusTone";
import { dolClosedWords } from "@/lib/perm";
import { CHANGE_COLUMNS, CHANGE_COLUMNS_WITH_DAY, ChangeTable } from "./ChangeTable";
import { DECIDED_COLUMNS, DECIDED_PAGE, DecidedTable } from "./DecidedTable";
import { DecidedFilters } from "./DecidedFilters";
import { anyDecidedFilter, type DecidedFilters as DecidedFilterState } from "@/lib/decidedFilter";
import { coverageFor, daysInRange, type CoverageWindows } from "@/lib/dateCoverage";
import { observedDaysIn, type ChangeRangeFeed } from "@/lib/changeFeedRange";
import { decidedFilterParams, decidedFilterPatch, decidedFiltersFrom } from "@/lib/lists/activityList";
import { listPageUrl, pageSlots } from "@/lib/lists/fetchListSlice";
// One line, deliberately: no-server-only-in-client.test.ts checks each import
// line on its own, so a type import wrapped over several lines reads as a
// runtime import of a "server-only" module.
import type { CaseChange, ChangeCalendar, ChangeDayFeed } from "@/lib/db/changes";
import type { DecidedCase, DecidedFeed } from "@/lib/db/decidedDays";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { useParamsFrozen, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { cn } from "@/lib/utils";
import { choiceVariants } from "@/components/ui/choice";
import { ChoiceRow } from "@/components/ui/choice-row";
import { PhonePart } from "@/components/ui/phone-part";
import { useListSize, writeQuery } from "@/components/ui/pagination";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { FoldCaret } from "@/components/data/Fold";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * Everything DOL moved on a day, searchable, filterable and sortable.
 *
 * WHY A CLIENT BROWSER AND NOT A ROUTE PARAM. Reading `searchParams` in the
 * page would make `/perm-queue#decisions` dynamic, and a dynamic page is a
 * server render on every visit. That is precisely the cost that took Turso to
 * 11.6 billion rows read in two days in August. The page stays static, ships
 * the newest day's first rows in its HTML, and everything else is a JSON
 * request for the page on screen.
 *
 * SO THE FIRST ROWS ARE ALWAYS IN THE PRERENDERED HTML. `initialDay` is the
 * server-rendered feed and it renders before any effect runs, which means the
 * content is readable with JavaScript broken and is visible to an extractor.
 *
 * A PAGE PER REQUEST, NEVER THE DAY (Nov 29 2026). Until then the whole day (up
 * to 5,000 rows) and the whole decided feed came in one request each, and a
 * script took them whole. Now each control asks the route for the page on
 * screen, at most 100 rows, counted against the reader's address. The route
 * keeps each day it read (src/lib/lists/wholeLists.ts), so a control costs no
 * database read; the search waits for typing to settle before it asks.
 *
 * A TRUNCATED LIST MUST NOT BE SORTABLE. The prerendered slice is the first
 * rows of the day by employer, so ordering it by wage or by status would put a
 * confident-looking answer over a sample. The controls stay disabled, and say
 * why, until the route has answered for the days on screen.
 *
 * THE DAY LIST COMES FROM THE CALENDAR, NOT FROM A DATE INPUT. Only days
 * carrying at least one adjudication event exist, and the record began
 * 2026-08-27 and cannot be extended backwards. A free date input would let
 * someone pick a day that can never have data and read the empty answer as
 * "DOL did nothing", which is false.
 */

/**
 * Rows per page. It opens at 25 on a wide screen: the day's table sits mid-page
 * above three figures, and fifty rows put two thousand pixels between the reader
 * and them. On a phone it opens at 10, where 25 of these rows ran three screens.
 * The control still offers 50 to 250.
 */
const PAGE_SIZES = [10, 25, 50, 100, 250] as const;

const CONTROL =
  `w-full disabled:cursor-not-allowed disabled:text-muted-foreground ${FIELD_BOX}`;
const NAV =
  "min-h-[44px] border-2 border-input bg-card px-4 text-sm font-bold hover:bg-tint disabled:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary";
const LABEL =
  "block text-sm font-bold text-muted-foreground";

/**
 * What DOL does not return on a live case, and therefore what this feed cannot
 * be filtered by.
 *
 * RENDERED, NOT OMITTED. A control that silently returns nothing teaches the
 * reader to distrust the site; a disabled one with its reason teaches them the
 * data model. Every field here exists on the DECIDED record and is filterable
 * on /perm-cases, which is where the link goes.
 */
const UNAVAILABLE: { slug: string; label: string; why: string }[] = [
  {
    slug: "wage",
    label: "Wage",
    why: "DOL returns no wage from the live case lookup. It arrives with the quarterly disclosure file, once the case is decided.",
  },
  {
    slug: "firm",
    label: "Law firm",
    why: "DOL names the attorney or agent only at publication, so a case still moving through the queue carries no firm.",
  },
  {
    slug: "state",
    label: "Worksite state",
    why: "The worksite is on the published record. The live lookup returns the employer. It doesn't return where the job is.",
  },
  {
    slug: "soc",
    label: "Occupation (SOC)",
    why: "The SOC code is on the published record. The live lookup returns the job title as filed, which is free text.",
  },
];

/**
 * The words for days that hold no change at all. What follows the plain fact is only what the calendar says about
 * the day (it isn't over, it was a federal holiday, it was a weekend), never that DOL did nothing: the record holds
 * changes on weekends and holidays too, fewer of them, and an empty day can also be one our checks missed.
 */
function nothingRecorded(when: string, oneDay: string | null, today: string): string {
  const head = `Our checks recorded no change ${when}.`;
  if (!oneDay) return head;
  if (oneDay === today) return `${head} Today's changes are added through the day as our checks see them.`;
  const closed = dolClosedWords(oneDay);
  if (closed) return `${head} It was ${closed}.`;
  const name = weekdayName(oneDay);
  return name === "Saturday" || name === "Sunday" ? `${head} DOL moves fewer cases on a weekend.` : head;
}

function longDate(iso: string): string {
  // No time zone arithmetic, so the server and every browser print the same day.
  const day = monthsLongDate(iso);
  return day ? `${weekdayName(iso)}, ${day}` : iso;
}

/** The days' figures without their rows: what the controls read, whatever the filters. */
type DayFigures = Omit<ChangeDayFeed, "changes">;

/** A page of observed changes (/api/case-changes), with the days' figures. */
interface ChangePageReply {
  rows: CaseChange[];
  matched: number;
  all: number;
  suggestions: string[];
  day: Omit<ChangeRangeFeed, "changes">;
}

/** A page of decided cases (/api/decided-cases), with the feed's figures and what the filter panel offers. */
interface DecidedPageReply {
  rows: DecidedCase[];
  matched: number;
  all: number;
  suggestions: string[];
  feed: Omit<DecidedFeed, "cases">;
  /** On a feed's first page only: the same on every page. */
  decidedOptions?: Record<string, { value: string; n: number }[]>;
}

/** Transition chips shown before "Show all": the busiest kinds of change. */
const CHIPS_SHOWN = 6;

/** The address names the feed's view travels under, beside `day` and `program`. */
const VIEW_PARAMS = ["q", "from-status", "to-status", "changes-sort", "changes-dir", "decided-sort", "decided-dir"] as const;
/** Two sets of the panel's filters compared by the parameters they'd send. */
const sameDecidedFilters = (a: DecidedFilterState, b: DecidedFilterState) =>
  JSON.stringify(decidedFilterParams(a)) === JSON.stringify(decidedFilterParams(b));
/** The decided panel's filters in an address, in the names its route reads (`d-state`, `d-wmin`). */
const decidedFiltersIn = (search: string): DecidedFilterState => {
  const p = new URLSearchParams(search);
  return decidedFiltersFrom((name) => p.get(name));
};
const CHANGES_DEFAULT: SortState = { key: "employer", dir: 1 };
const DECIDED_DEFAULT: SortState = { key: "decided", dir: -1 };
const CHANGE_SORT_KEYS = new Set(CHANGE_COLUMNS_WITH_DAY.map((c) => c.key));
const DECIDED_SORT_KEYS = new Set(DECIDED_COLUMNS.map((c) => c.key));

/** A table's sort as the address names it; a column the table doesn't have opens in the table's own order. */
function sortFromAddress(key: string | null, dir: string | null, keys: ReadonlySet<string>, fallback: SortState): SortState {
  if (!key || !keys.has(key)) return fallback;
  return { key, dir: dir === "desc" ? -1 : dir === "asc" ? 1 : key === fallback.key ? fallback.dir : 1 };
}

/** A table's sort in the address: nothing for the table's own order. */
function sortToAddress(name: string, sort: SortState, fallback: SortState): Record<string, string | null> {
  const own = sort.key === fallback.key && sort.dir === fallback.dir;
  return {
    [`${name}-sort`]: own ? null : sort.key,
    [`${name}-dir`]: own ? null : sort.dir === -1 ? "desc" : "asc",
  };
}

/** Distinct values of one end of a transition, busiest first. */
function ends(
  feed: Pick<ChangeDayFeed, "transitions"> | null,
  side: "fromStatus" | "toStatus",
): { status: string; n: number }[] {
  const totals = new Map<string, number>();
  for (const t of feed?.transitions ?? []) {
    totals.set(t[side], (totals.get(t[side]) ?? 0) + t.n);
  }
  return [...totals]
    .map(([status, n]) => ({ status, n }))
    .sort((a, b) => b.n - a.n || a.status.localeCompare(b.status));
}

export function ChangeFeedBrowser({
  calendar,
  initialDay,
  windows,
}: {
  calendar: ChangeCalendar;
  initialDay: ChangeDayFeed;
  /**
   * What each record can answer, measured on the server.
   *
   * PASSED IN RATHER THAN FETCHED. The page is static and already reads it
   * once per regeneration; asking again from the browser would add a request
   * per visitor for two dates that change when a quarterly file lands.
   */
  windows: CoverageWindows;
}) {
  const id = useId();
  const days = calendar.days;
  // The most recent handful, newest first. Capped because this is a shortcut,
  // not a second navigation: the date input is the way to reach any day.
  const recentDays = days.slice(0, 6);

  // `date` is the FROM end and `rangeTo` the TO end; equal means a single day,
  // which is the common case and the one the URL and the caption assume.
  const [date, setDate] = useState(initialDay.date);
  const [rangeTo, setRangeTo] = useState(initialDay.date);
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState<ChangeProgram | "">("");
  const [fromStatus, setFromStatus] = useState("");
  // The transition chips show the busiest few; the rest wait behind "Show
  // all": a day carries 30-odd, which would bury the table.
  const [allChips, setAllChips] = useState(false);
  const [toStatus, setToStatus] = useState("");
  const [sort, setSort] = useState<SortState>(CHANGES_DEFAULT);
  // Its own sort: the two tables have different columns, and sharing one key
  // would silently fall back to unsorted whenever the reader switched dates
  // across the boundary.
  const [decidedSort, setDecidedSort] = useState<SortState>(DECIDED_DEFAULT);
  const [page, setPage] = useState(0);
  // The screen's size until the reader picks one (the shared rule every list follows).
  const listSize = useListSize({ options: PAGE_SIZES });
  const pageSize = listSize.size;
  // A day bar in the daily pulse links here with `?day=YYYY-MM-DD`: open that
  // day. Read through useUrlSearchParams, inside the page's
  // SearchParamsBoundary, so the page itself stays static. Adjusted during
  // render (not in an effect), so the first paint already shows the day.
  const dayParam = useUrlSearchParams().get("day");
  const [seenDayParam, setSeenDayParam] = useState<string | null>(null);
  if (dayParam !== seenDayParam) {
    setSeenDayParam(dayParam);
    if (dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) && dayParam <= easternDay()) {
      setDate(dayParam);
      setRangeTo(dayParam);
      setPage(0);
    }
  }
  // A link can name the program too (`?program=pwd`: the daily page's "Every wage request DOL moved that day"), read
  // the same way. An unknown value leaves every program shown.
  const programParam = useUrlSearchParams().get("program");
  const [seenProgramParam, setSeenProgramParam] = useState<string | null>(null);
  if (programParam !== seenProgramParam) {
    setSeenProgramParam(programParam);
    if (programParam && isChangeProgram(programParam)) {
      setProgram(programParam);
      setPage(0);
    }
  }
  // The decided half's own filters, over the rows already loaded.
  const [decidedFilters, setDecidedFilters] = useState<DecidedFilterState>({});

  // ALWAYS THE WHOLE DAY. One URL shape means one cache entry per day rather
  // than one per row cap, and it is the request that makes every control below
  // free. `limit` is clamped again on the server.
  // A backwards range is clamped rather than rejected: dragging the first date
  // past the second is an ordinary slip, and refusing it mid-edit is hostile.
  const range = useMemo(
    () => ({ from: date, to: rangeTo < date ? date : rangeTo }),
    [date, rangeTo],
  );
  const cov = useMemo(() => coverageFor(range, windows), [range, windows]);
  const span = daysInRange(range);

  // The outer bounds of everything we hold, so the native picker cannot offer
  // a date that can only ever be empty. `ceiling` is today rather than the
  // last observation: today is a legitimate question whose answer may be
  // "nothing yet".
  const starts = [windows.decided?.from, windows.observed?.from].filter(
    (v): v is string => typeof v === "string",
  );
  const floor = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : undefined;
  const ceiling = easternDay();

  // WHICH RECORD CAN ANSWER DECIDES WHICH CONTROLS ARE LIVE, per selection.
  // Not a blanket rule: the four fields below exist on every published case,
  // so on a date inside the quarterly files they work in full. They are dead
  // only on a date we merely observed, which is what `hasDecided` says.
  // Bound to a local so the narrowing survives into the template strings.
  const decidedWindow = cov.decided;
  const hasDecided = decidedWindow !== null;
  const hasObserved = cov.observed !== null;

  // EVERY CONTROL ASKS FOR ONE PAGE (Nov 29 2026). Both halves used to load whole (a day up to 5,000 rows, the
  // decided feed up to 1,000 a program) and search, filter, sort and page in the browser; a script took the lot in
  // one request. Now each change of a control asks the route for the one page on screen, at most 100 rows, counted
  // against the reader's address, and the route answers with the same rules (src/lib/lists/activityList.ts). A
  // keystroke waits a quarter second before it asks.
  const [settledSearch, setSettledSearch] = useState(search.trim());
  useEffect(() => {
    const t = setTimeout(() => setSettledSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // THE VIEW IN THE ADDRESS. A link opens the search, the status filters and both tables' sorts it names, read like
  // the day and the program above; each change here is written back in place, the day and the program with it, so a
  // reload or a shared link keeps the view. The stand-in drawn without parameters never writes: it would wipe them.
  const viewParams = useUrlSearchParams();
  const frozen = useParamsFrozen();
  const viewSig = VIEW_PARAMS.map((k) => viewParams.get(k) ?? "").join("|");
  const [seenViewSig, setSeenViewSig] = useState<string | null>(null);
  if (viewSig !== seenViewSig) {
    const opening = seenViewSig === null;
    setSeenViewSig(viewSig);
    // The decided panel's filters (`d-state=CA&d-wmin=100000`) are taken when the feed opens, and on Back and Forward
    // below. Not on every change of the address: the panel's own writes come back through it a moment later, and
    // taking one of those would undo a wage typed since.
    if (opening) {
      const filtersAsked = decidedFiltersIn(viewParams.toString());
      if (!sameDecidedFilters(filtersAsked, decidedFilters)) setDecidedFilters(filtersAsked);
    }
    // Only what differs from the view on screen is taken: the feed's own writes come back here unchanged.
    let moved = false;
    const qAsked = (viewParams.get("q") ?? "").slice(0, SEARCH_TEXT_MAX).trim();
    if (qAsked !== settledSearch) {
      setSearch(qAsked);
      setSettledSearch(qAsked);
      moved = true;
    }
    const fromAsked = viewParams.get("from-status") ?? "";
    const toAsked = viewParams.get("to-status") ?? "";
    if (fromAsked !== fromStatus || toAsked !== toStatus) {
      setFromStatus(fromAsked);
      setToStatus(toAsked);
      moved = true;
    }
    const changesAsked = sortFromAddress(viewParams.get("changes-sort"), viewParams.get("changes-dir"), CHANGE_SORT_KEYS, CHANGES_DEFAULT);
    if (changesAsked.key !== sort.key || changesAsked.dir !== sort.dir) {
      setSort(changesAsked);
      moved = true;
    }
    const decidedAsked = sortFromAddress(viewParams.get("decided-sort"), viewParams.get("decided-dir"), DECIDED_SORT_KEYS, DECIDED_DEFAULT);
    if (decidedAsked.key !== decidedSort.key || decidedAsked.dir !== decidedSort.dir) setDecidedSort(decidedAsked);
    if (moved) setPage(0);
  }
  useEffect(() => {
    if (frozen) return;
    const back = () => {
      const asked = decidedFiltersIn(window.location.search);
      setDecidedFilters((now) => (sameDecidedFilters(asked, now) ? now : asked));
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [frozen]);
  const singleDay = date === rangeTo;
  useEffect(() => {
    if (frozen) return;
    writeQuery(
      {
        day: singleDay && date !== initialDay.date ? date : null,
        program: program || null,
        q: settledSearch || null,
        "from-status": fromStatus || null,
        "to-status": toStatus || null,
        ...sortToAddress("changes", sort, CHANGES_DEFAULT),
        ...sortToAddress("decided", decidedSort, DECIDED_DEFAULT),
        ...decidedFilterPatch(decidedFilters),
      },
      { replace: true },
    );
  }, [frozen, singleDay, date, initialDay.date, program, settledSearch, fromStatus, toStatus, sort, decidedSort, decidedFilters]);

  // The decided half: its own page and rows-per-page choice, as its table had them.
  const decidedList = useListSize(DECIDED_PAGE);
  const [decidedPage, setDecidedPage] = useState(1);
  const decidedAsk = useMemo(
    () => ({
      q: settledSearch,
      sort: decidedSort.key,
      desc: decidedSort.dir === -1,
      facets: { program, status: toStatus },
      extra: decidedFilterParams(decidedFilters),
    }),
    [settledSearch, decidedSort, program, toStatus, decidedFilters],
  );
  // A new question starts at page 1, as the table's own pager did.
  const decidedQuestion = `${decidedWindow?.from}|${decidedWindow?.to}|${JSON.stringify(decidedAsk)}|${decidedList.size}`;
  const [seenDecidedQuestion, setSeenDecidedQuestion] = useState(decidedQuestion);
  if (seenDecidedQuestion !== decidedQuestion) {
    setSeenDecidedQuestion(decidedQuestion);
    setDecidedPage(1);
  }
  const decidedQuery = decidedWindow
    ? listPageUrl(
        `/api/decided-cases?from=${decidedWindow.from}&to=${decidedWindow.to}`,
        decidedAsk,
        (decidedPage - 1) * decidedList.size,
        decidedList.size,
      )
    : "skip";
  const {
    data: decidedData,
    previous: decidedPrevious,
    failed: decidedFailed,
    failure: decidedFailure,
    retry: retryDecided,
  } = usePublicQuery<DecidedPageReply>(decidedQuery, { clearFor: "/api/decided-cases" });
  // Only paint a response that answers the range currently on screen: a slow
  // reply for a range the reader has already moved off must not land. While the
  // next page of the same range is on its way, the one in hand stays, dimmed.
  const forWindow = (r: DecidedPageReply | undefined) =>
    r?.feed && decidedWindow && r.feed.range.from === decidedWindow.from && r.feed.range.to === decidedWindow.to
      ? r
      : null;
  const decidedReply = forWindow(decidedData) ?? (decidedFailed ? null : forWindow(decidedPrevious));
  const decided = decidedReply?.feed ?? null;
  const decidedBusy = decidedReply !== null && forWindow(decidedData) === null && !decidedFailed;
  const decidedMatched = decidedReply?.matched ?? 0;
  const decidedRows = decidedReply?.rows ?? [];
  const decidedPageCount = Math.max(1, Math.ceil(decidedMatched / decidedList.size));
  // What the filter panel offers comes with a feed's first page and holds for its others.
  const windowKey = `${decidedWindow?.from}|${decidedWindow?.to}`;
  const [heldOptions, setHeldOptions] = useState<{ key: string; options: Record<string, { value: string; n: number }[]> } | null>(null);
  const sentOptions = decidedReply?.decidedOptions;
  if (sentOptions && (heldOptions?.key !== windowKey || heldOptions.options !== sentOptions)) {
    setHeldOptions({ key: windowKey, options: sentOptions });
  }
  const decidedOptions = sentOptions ?? (heldOptions?.key === windowKey ? heldOptions.options : undefined);

  // WHICH DAYS TO LOAD. One day is the common case. A range over days DOL hasn't
  // published loads each day in it that holds a change, newest first, up to
  // RANGE_DAYS_MAX (src/lib/changeFeedRange.ts), and adds them up. Until Nov 11
  // 2026 a range here loaded nothing and the controls printed zeros.
  const single = span === 1;
  const observedRange = cov.observed;
  const plan = useMemo(
    () =>
      !observedRange
        ? { dates: [] as string[], left: 0 }
        : single
          ? { dates: [date], left: 0 }
          : observedDaysIn(observedRange, calendar),
    [observedRange, single, date, calendar],
  );
  // THE OBSERVED HALF: ONE REQUEST FOR THE PAGE, NOT ONE PER DAY. The route reads the plan's days (each kept on
  // the server), adds them up and answers the page with the days' figures. A page of 250 is three requests of 100,
  // in fixed slots, because hooks can't sit in a loop; an unused slot skips.
  const daysEndpoint = plan.dates.length > 0 ? `/api/case-changes?dates=${plan.dates.join(",")}` : null;
  const observedAsk = useMemo(
    () => ({
      q: settledSearch,
      sort: sort.key,
      desc: sort.dir === -1,
      facets: { program, from: fromStatus, to: toStatus },
    }),
    [settledSearch, sort, program, fromStatus, toStatus],
  );
  const slotsAsked = pageSlots(page * pageSize, pageSize);
  const slotUrl = (i: number) => {
    const s = slotsAsked[i];
    return daysEndpoint && s ? listPageUrl(daysEndpoint, observedAsk, s.offset, s.limit) : "skip";
  };
  const o0 = usePublicQuery<ChangePageReply>(slotUrl(0), { clearFor: "/api/case-changes" });
  const o1 = usePublicQuery<ChangePageReply>(slotUrl(1));
  const o2 = usePublicQuery<ChangePageReply>(slotUrl(2));
  const slots = [o0, o1, o2].slice(0, Math.max(1, slotsAsked.length));
  const failedSlot = daysEndpoint ? slots.find((s) => s.failed) : undefined;
  const failed = failedSlot !== undefined;
  const failure = failedSlot?.failure ?? null;
  const retry = () => {
    for (const s of slots) if (s.failed) s.retry();
  };

  // An answer counts only for the days on screen: a slow response for days the
  // reader has just navigated away from must not paint. A range paints once its
  // answer is in, so no total is ever a part of the answer.
  const newest = plan.dates[0];
  const oldest = plan.dates[plan.dates.length - 1];
  const forDays = (r: ChangePageReply | undefined) =>
    r?.day && r.day.date === newest && r.day.since === oldest ? r : null;
  const fresh = slots.every((s) => forDays(s.data) !== null) ? slots.map((s) => forDays(s.data)!) : null;
  // While the next page of the same days is on its way, the one in hand stays, dimmed.
  const held = fresh ? null : failed ? null : forDays(o0.data) ?? forDays(o0.previous);
  const answer = fresh?.[0] ?? held;
  const preview = single && date === initialDay.date ? initialDay : null;
  const ready = answer !== null;
  // A sort picked before the whole day has come back goes out with the request: the first rows dim until the day
  // arrives in that order, so a click never looks ignored.
  const sortPending = !ready && (sort.key !== CHANGES_DEFAULT.key || sort.dir !== CHANGES_DEFAULT.dir);
  const observedBusy = (ready && fresh === null) || sortPending;
  /** The days' figures: the route's, once it answered; the prerendered day's before. */
  const feed: DayFigures | null = answer ? answer.day : preview;
  /** Rows the route holds for these days (the day's cap can leave it under the total). */
  const loaded = answer ? answer.all : (preview?.changes.length ?? 0);
  /** "on November 11, 2026", or "from November 10 to November 11, 2026" for a range. */
  const when =
    feed && !single && answer && answer.day.since !== answer.day.date
      ? `from ${longDate(answer.day.since)} to ${longDate(answer.day.date)}`
      : feed
        ? `on ${longDate(feed.date)}`
        : "";
  const columns = single ? CHANGE_COLUMNS : CHANGE_COLUMNS_WITH_DAY;

  const reset = () => setPage(0);

  // A few dozen kinds of change: worked out each render, which costs less than keeping it.
  const fromEnds = ends(feed, "fromStatus");
  const toEnds = ends(feed, "toStatus");

  // Before the route answers, the prerendered day's first rows, in the order they were drawn: every control that
  // would reorder or narrow them is off until then.
  const previewRows = useMemo(() => sortRows(preview?.changes ?? [], columns, sort), [preview, columns, sort]);
  /** Changes that match the search and filters. */
  const matchedCount = answer ? answer.matched : previewRows.length;

  // An employer name the days hold, close to a search that matched nothing: DOL
  // prints each employer its own way, and a typo would otherwise read as "DOL did
  // nothing for them". Each route ranks its own names; the two lists are joined.
  const nameSuggestions =
    search.trim().length < 3 || (matchedCount > 0 && decidedMatched > 0)
      ? []
      : [...new Set([...(answer?.suggestions ?? []), ...(decidedReply?.suggestions ?? [])])]
          .slice(0, 5)
          .map((n) => ({ label: n, onPick: () => setSearch(n) }));

  const pages = Math.max(1, Math.ceil(matchedCount / pageSize));
  // Clamped rather than reset by an effect: a filter that shrinks the result
  // below the current page would otherwise render an empty table with a pager
  // insisting there are rows. The clamp then asks for the page it shows.
  const current = Math.min(page, pages - 1);
  useEffect(() => {
    if (ready && page > current) setPage(current);
  }, [ready, page, current]);
  const start = current * pageSize;
  const rows = fresh
    ? fresh.flatMap((r) => r.rows)
    : held
      ? held.rows
      : previewRows.slice(start, start + pageSize);

  /**
   * Move the selection one calendar day.
   *
   * BY A DAY, NOT TO THE NEXT DAY WE HOLD SOMETHING FOR. Skipping empty days
   * hides them, and "DOL decided nothing on this Sunday" is a true and useful
   * answer. The buttons keep a single-day selection single.
   */
  const shiftDay = (delta: number) => {
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + delta);
    const iso = next.toISOString().slice(0, 10);
    if (floor !== undefined && iso < floor) return;
    if (iso > ceiling) return;
    setDate(iso);
    if (rangeTo === date || rangeTo < iso) setRangeTo(iso);
    reset();
  };

  const filtering =
    search.trim() !== "" || program !== "" || fromStatus !== "" || toStatus !== "";
  const capped = feed !== null && ready && loaded < feed.total;

  return (
    <div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        <div>
          <label htmlFor={`${id}-day`} className={LABEL}>
            From date
          </label>{" "}
          {/* A FREE DATE INPUT, NOT A LIST OF DAYS WE HAPPEN TO HOLD.
              The old picker offered only days carrying an observed event, so
              it started 2026-08-26 and looked capped at a week. The published
              files answer any day back to 2023-10-01, which is the larger half
              of the record by three orders of magnitude. A date we hold
              nothing for is answered in words below rather than refused: an
              empty table reads as "DOL did nothing", which is a different and
              false claim. */}
          <input
            id={`${id}-day`}
            type="date"
            value={date}
            min={floor}
            max={ceiling}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              setDate(v);
              // A single day is the common case, so the far end follows the
              // near one unless the reader has deliberately widened it.
              if (rangeTo === date) setRangeTo(v);
              reset();
            }}
            className={`${CONTROL} mt-1`}
          />
        </div>{" "}
        <div>
          <label htmlFor={`${id}-day-to`} className={LABEL}>
            To date
          </label>{" "}
          <input
            id={`${id}-day-to`}
            type="date"
            value={rangeTo}
            min={date}
            max={ceiling}
            aria-describedby={`${id}-span`}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              setRangeTo(v);
              reset();
            }}
            className={`${CONTROL} mt-1`}
          />{" "}
          <p id={`${id}-span`} className="mt-1 text-sm text-muted-foreground">
            {span === 1 ? "One day. Widen to see a range." : `${formatInt(span)} days.`}
          </p>
        </div>{" "}
        {/* WHAT THE OLD PICKER WAS GOOD AT, KEPT.
            Replacing the day list with a free date input gained three years of
            reach and lost the one thing the list did well: showing at a glance
            which recent days our sweep actually recorded something on. A date
            input cannot say that, so the busiest few are one tap away. */}
        {recentDays.length > 0 ? (
          <div className="sm:col-span-2 lg:col-span-4">
            <span className={LABEL}>Days with a recorded change</span>{" "}
            <div className="mt-1 flex flex-wrap gap-2">
              {recentDays.map((d) => (
                <Fragment key={d.date}>
                  <button
                    type="button"
                    aria-pressed={date === d.date && rangeTo === d.date}
                    className={choiceVariants({ on: date === d.date && rangeTo === d.date })}
                    onClick={() => {
                      setDate(d.date);
                      setRangeTo(d.date);
                      reset();
                    }}
                  >
                    {shortDate(d.date) ?? d.date} ({formatInt(d.total)})
                  </button>{" "}
                </Fragment>
              ))}
            </div>
          </div>
        ) : null}
        <div>
          <label htmlFor={`${id}-q`} className={LABEL}>
            Search these dates
          </label>{" "}
          <RecentSearchesField
            record="filter"
            value={search}
            onRestore={(v) => {
              setSearch(v);
              reset();
            }}
            restoreFromUrl
            className="mt-1"
          >
            <input
              id={`${id}-q`}
              type="search"
              value={search}
              disabled={!ready}
              onChange={(e) => {
                setSearch(e.target.value);
                reset();
              }}
              placeholder="Search"
              maxLength={120}
              autoComplete="off"
              aria-describedby={`${id}-q-hint`}
              className={CONTROL}
            />
          </RecentSearchesField>{" "}
          <p id={`${id}-q-hint`} className="mt-1 text-sm text-muted-foreground">
            Case number, employer, job title. Occupation and state too on
            published dates.
          </p>
        </div>{" "}
        <div>
          <label htmlFor={`${id}-from`} className={LABEL}>
            Changed from
          </label>{" "}
          <select
            id={`${id}-from`}
            value={fromStatus}
            disabled={!ready}
            onChange={(e) => {
              setFromStatus(e.target.value);
              reset();
            }}
            className={`${CONTROL} mt-1`}
          >
            <option value="">Any status</option>
            {fromEnds.map((o) => (
              <Fragment key={o.status}>
                <option value={o.status}>
                  {prettyStatus(o.status)} ({formatInt(o.n)})
                </option>
              {" "}
              </Fragment>
            ))}
          </select>
        </div>{" "}
        <div>
          <label htmlFor={`${id}-to`} className={LABEL}>
            Changed to
          </label>{" "}
          <select
            id={`${id}-to`}
            value={toStatus}
            disabled={!ready}
            onChange={(e) => {
              setToStatus(e.target.value);
              reset();
            }}
            className={`${CONTROL} mt-1`}
          >
            <option value="">Any status</option>
            {toEnds.map((o) => (
              <Fragment key={o.status}>
                <option value={o.status}>
                  {prettyStatus(o.status)} ({formatInt(o.n)})
                </option>
              {" "}
              </Fragment>
            ))}
          </select>
        </div>
      </div>{" "}
      {/* From lg up this row is a wrapping line, never a four-column grid: the four page sizes need 239px (four
          44px targets), a quarter of the column beside the rail is as little as 153px, and in a grid cell the last
          size ran under "Earlier day". Each part keeps its own width, and the day buttons drop to a second line
          when the column can't hold all three. Program keeps a quarter, so it lines up with the search box above,
          and never less than 13.5rem, the room "All programs (1,640)" needs to be read whole. */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end [&>*]:min-w-0">
        <div className="lg:w-[max(13.5rem,calc(25%-0.5625rem))]">
          <label htmlFor={`${id}-program`} className={LABEL}>
            Program
          </label>{" "}
          <select
            id={`${id}-program`}
            value={program}
            disabled={!ready}
            onChange={(e) => {
              setProgram(e.target.value as ChangeProgram | "");
              reset();
            }}
            className={`${CONTROL} mt-1`}
          >
            {/* A count is printed only once it's known. While a day or a range is still loading, and for dates
                our own record doesn't cover, "(0)" would read as "DOL moved nothing". */}
            <option value="">{feed ? `All programs (${formatInt(feed.total)})` : "All programs"}</option>
            {CHANGE_PROGRAMS.map((p) => {
              const n = feed?.byProgram[p] ?? 0;
              return (
                <Fragment key={p}>
                  {/* Disabled rather than hidden: a program with nothing on this
                      day is a fact about the day, and hiding it would read as
                      the program not existing. */}
                  <option value={p} disabled={n === 0}>
                    {feed ? `${PROGRAM_LABEL[p]} (${formatInt(n)})` : PROGRAM_LABEL[p]}
                  </option>
                {" "}
                </Fragment>
              );
            })}
          </select>
        </div>{" "}
        {/* Five page sizes, one tap each; they wrap on the narrowest phones rather than run past the edge. */}
        <ChoiceRow
          label="Rows per page"
          labelClassName={LABEL}
          className="lg:shrink-0"
          rowClassName="mt-1 flex-wrap gap-1"
          options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n), ariaLabel: `${n} rows per page` }))}
          value={String(pageSize)}
          disabled={!ready}
          onChange={(v) => {
            listSize.setSize(Number(v));
            reset();
          }}
        />{" "}
        <div className="flex items-end gap-3 sm:col-span-2 lg:shrink-0">
          <button
            type="button"
            className={NAV}
            disabled={floor !== undefined && date <= floor}
            onClick={() => shiftDay(-1)}
          >
            Earlier day
          </button>{" "}
          <button
            type="button"
            className={NAV}
            disabled={date >= ceiling}
            onClick={() => shiftDay(1)}
          >
            Later day
          </button>{" "}
          <button
            type="button"
            className={NAV}
            disabled={!filtering}
            onClick={() => {
              setSearch("");
              setProgram("");
              setFromStatus("");
              setToStatus("");
              reset();
            }}
          >
            Clear filters
          </button>
        </div>
      </div>

      {/* WHAT THE CHOSEN DATES CAN ACTUALLY ANSWER.
          Stated before any table, because an empty table and a date we hold
          nothing for look identical and mean opposite things. */}
      {/* ONE LINE FIRST, THE REST FOLDED. The answer to "what
          do these dates hold" is one of four short facts; the detail behind it
          stays a click away, in the DOM for search either way. */}
      {/* With nothing held for the dates there's no list to read instead, so the reason opens by itself. */}
      <details className="group/fold mt-6 bg-tint" open={!hasDecided && !hasObserved ? true : undefined}>
        <summary className="flex min-h-[44px] cursor-pointer items-center px-4 py-2 text-base font-bold gap-1.5">
          {hasDecided && hasObserved
            ? "These dates cross DOL's published files and our own check"
            : hasDecided
              ? "DOL published these decisions: every filter works"
              : hasObserved
                ? "Newer than DOL's last file: what our check saw change"
                : "We hold nothing for these dates"}
          {" "}
          <FoldCaret />
        </summary>{" "}
        <div className="border-t-2 border-border px-4 py-3">
        {hasDecided || hasObserved ? (
        <p className="mt-2 text-base leading-relaxed text-soft">
          {hasDecided && hasObserved ? (
            <>
              This range crosses both records. DOL&apos;s published files cover{" "}
              <strong>{decidedWindow?.from}</strong> to{" "}
              <strong>{decidedWindow?.to}</strong>, with the wage, worksite and
              occupation on every case. Our own check covers{" "}
              <strong>{cov.observed?.from}</strong> to{" "}
              <strong>{cov.observed?.to}</strong>, which is the only record of
              anything still moving. Both are below, kept apart.
            </>
          ) : hasDecided ? (
            <>
              DOL published these decisions, so every filter and column works,
              including the wage, the worksite state and the occupation.
            </>
          ) : (
            <>
              These dates are newer than DOL&apos;s last published file, so what
              follows is what our check saw change. DOL returns five
              fields on a case that&apos;s still moving, so the wage, law firm,
              worksite and occupation aren&apos;t available for these dates.
            </>
          )}
          {cov.uncoveredDays > 0 ? (
            <>
              {" "}
              <strong>{formatInt(cov.uncoveredDays)}</strong> of the{" "}
              {formatInt(cov.totalDays)} days selected fall between the two records
              and aren&apos;t covered by either.
            </>
          ) : null}
        </p>
        ) : (
          // A day before the first file isn't in the gap between the two records: it's before both.
          floor && range.to < floor ? (
          <p className="mt-2 text-base leading-relaxed text-soft">
            The oldest DOL file held here starts on <strong>{floor}</strong>, and these dates are earlier. Pick a
            day from then on.
          </p>
          ) : (
          <p className="mt-2 text-base leading-relaxed text-soft">
            DOL&apos;s published files run to{" "}
            <strong>{windows.decided?.to ?? "no loaded file"}</strong> and our
            own record starts{" "}
            <strong>{windows.observed?.from ?? "not yet"}</strong>. Dates
            between the two are a gap in the record, and it closes from the left when
            DOL publishes its next quarterly file. It doesn&apos;t mean DOL
            did nothing.
          </p>
          )
        )}
      </div>
      </details>

      {/* THE DISABLED-FILTER EXPLANATION, AND ONLY WHEN IT APPLIES.
          It used to be a permanent panel of four dead controls, which said
          these fields can never be filtered. They can: they exist on every
          published case. They are dead only on dates we merely observed.

          `key` forces a remount when that flips, so the panel re-opens itself
          on a date that needs the explanation and closes on one that does not
          - while still letting the reader toggle it within a selection. An
          `open` prop alone would stick at its first value. */}
      <details
        key={hasDecided ? "filters-live" : "filters-off"}
        className="group/fold mt-4 border-border bg-card border"
      >
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold hover:bg-tint flex items-center gap-1.5">
          {hasDecided
            ? "Wage, law firm, worksite and occupation: available for these dates"
            : "Why wage, law firm, worksite and occupation are off for these dates"}
          {" "}
          <FoldCaret />
        </summary>{" "}
        <div className="border-t-2 border-border px-4 py-3">
          <p className="text-base leading-relaxed text-soft">
            {hasDecided ? (
              <>
                These four arrive with the quarterly disclosure file, and the
                dates you picked are inside it, so they&apos;re filterable and
                sortable here and on the{" "}
                <IntentLink
                  href="/perm-cases"
                  className="link"
                >
                  decided case browser
                </IntentLink>
                .
              </>
            ) : (
              <>
                DOL returns five fields on a case that&apos;s still moving: the
                number, the employer, the job title, the filing date and the
                status. The four below arrive only when the case is published in
                a quarterly file. Pick a date inside the published range and
                they switch on, or use the{" "}
                <IntentLink
                  href="/perm-cases"
                  className="link"
                >
                  decided case browser
                </IntentLink>
                .
              </>
            )}
          </p>
          {!hasDecided ? (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              {UNAVAILABLE.map((u) => (
                <Fragment key={u.slug}>
                  <li className="bg-tint p-3 border-2 border-border">
                    <span className={LABEL}>{keepWhole(u.label)}</span>{" "}
                    <span className="mt-1 block text-sm leading-relaxed text-soft">
                      {u.why}
                    </span>
                  </li>{" "}
                </Fragment>
              ))}
            </ul>
          ) : null}
        </div>
      </details>

      {hasDecided ? (
        <section className="mt-8">
          <h3 className="font-heading text-xl font-bold">
            {span === 1
              ? `Decided on ${longDate(range.from)}`
              : `Decided between ${longDate(decidedWindow?.from ?? range.from)} and ${longDate(decidedWindow?.to ?? range.to)}`}
          </h3>{" "}
          {decided ? (
            <>
              <p className="mt-2 text-base leading-relaxed text-soft">
                {decided.totals ? (
                  <>
                    DOL decided {formatInt(
                      decided.totals.perm + decided.totals.pwd + decided.totals.lca,
                    )}{" "}
                    cases: {formatInt(decided.totals.perm)} PERM,{" "}
                    {formatInt(decided.totals.pwd)} wage requests and{" "}
                    {formatInt(decided.totals.lca)} LCAs. From DOL&apos;s published
                    quarterly file, so each carries its wage, worksite and
                    occupation.
                  </>
                ) : (
                  <>
                    Showing {formatInt(decidedMatched)} of the decisions in this
                    range. An exact total isn&apos;t counted across a range, because
                    counting one walks every row in it.
                  </>
                )}
                {decided.capped ? (
                  <>
                    {" "}
                    The list is cut at {formatInt(1000)} rows per program, so narrow the
                    dates to see the rest.
                  </>
                ) : null}
              </p>
              {decidedReply && decidedReply.all > 0 && decidedOptions ? (
                <DecidedFilters
                  options={decidedOptions}
                  value={decidedFilters}
                  onChange={setDecidedFilters}
                />
              ) : null}
              {decidedMatched === 0 && decidedReply && decidedReply.all > 0 ? (
                <div className="mt-4 bg-tint p-4 text-base border-2 border-border">
                  <p>
                    None of the {formatInt(decidedReply.all)} decisions loaded for
                    these dates match
                    {anyDecidedFilter(decidedFilters) ? " those filters" : " that search"}.
                    Clearing them brings the rows back.
                  </p>{" "}
                  <DidYouMean className="mt-3" suggestions={nameSuggestions} />
                </div>
              ) : decidedMatched === 0 ? (
                <p className="mt-4 bg-tint p-4 text-base border-2 border-border">
                  DOL published no decisions for these dates. That&apos;s a real
                  answer. Nothing is missing.
                </p>
              ) : (
                <DecidedTable
                  rows={decidedRows}
                  paging={{
                    page: Math.min(decidedPage, decidedPageCount),
                    pageCount: decidedPageCount,
                    onPage: setDecidedPage,
                    total: decidedMatched,
                    perPage: decidedList.size,
                    per: {
                      per: decidedList.size,
                      options: decidedList.options,
                      setPer: (n: number) => {
                        decidedList.setSize(n);
                        setDecidedPage(1);
                      },
                    },
                    busy: decidedBusy,
                  }}
                  sort={decidedSort}
                  onSort={(k) =>
                    setDecidedSort((cur) => nextSort(cur, k, DECIDED_COLUMNS))
                  }
                  caption={`Cases DOL decided, with the outcome, wage, worksite, occupation, law firm and, on PERM cases, the worker's citizenship and visa, with education on DOL's old form`}
                />
              )}
            </>
          ) : decidedFailed ? (
            <RequestFailed
              what="Those decisions"
              failure={decidedFailure}
              onRetry={retryDecided}
              className="mt-4 bg-tint p-4 border-2 border-border"
            />
          ) : (
            <p className="mt-4 text-base text-soft" role="status">
              Loading decisions for these dates…
            </p>
          )}
        </section>
      ) : null}

      {!hasObserved ? null : feed ? (
        <div className="mt-6">
          {feed.transitions[0] ? (
            <PhonePart
              title="The most common changes"
              line={`${prettyStatus(feed.transitions[0].fromStatus)} to ${prettyStatus(feed.transitions[0].toStatus)} leads with ${formatInt(feed.transitions[0].n)}.`}
              className="mb-4 sm:mb-0"
            >
              <div className="max-sm:pt-3">
          <ul className="m-0 mb-4 flex list-none flex-wrap gap-2 p-0">
            {(allChips || fromStatus || toStatus ? feed.transitions : feed.transitions.slice(0, CHIPS_SHOWN)).map((t) => {
              const on = fromStatus === t.fromStatus && toStatus === t.toStatus;
              return (
                <Fragment key={`${t.fromStatus}>${t.toStatus}`}>
                  {/* A chip's parts wrap inside it: two of DOL's long statuses side by side ("ACCEPTED - PENDING
                      RECRUITMENT FULL CERT") came to about 300px, wider than a 320px phone leaves (Nov 26 2026). */}
                  <li className="min-w-0 max-w-full">
                    <button
                      type="button"
                      disabled={!ready}
                      aria-pressed={on}
                      onClick={() => {
                        setFromStatus(on ? "" : t.fromStatus);
                        setToStatus(on ? "" : t.toStatus);
                        reset();
                      }}
                      className={cn(choiceVariants({ on }), "max-w-full flex-wrap justify-start py-1.5 text-left")}
                    >
                      <span className={on ? undefined : "text-muted-foreground"}>
                        {prettyStatus(t.fromStatus)}
                      </span>{" "}
                      <ArrowRightIcon aria-hidden="true" weight="bold" className="inline size-4 align-[-0.125em]" />{" "}
                      <span className="font-bold">{prettyStatus(t.toStatus)}</span>{" "}
                      <b className="ml-1 font-bold tabular-nums">{formatInt(t.n)}</b>
                    </button>
                  </li>{" "}
                </Fragment>
              );
            })}
          </ul>{" "}
          {feed.transitions.length > CHIPS_SHOWN && !fromStatus && !toStatus ? (
            <button
              type="button"
              onClick={() => setAllChips((v) => !v)}
              aria-expanded={allChips}
              className="mb-4 inline-flex min-h-[44px] items-center border-2 border-input bg-background px-3 text-sm font-bold hover:bg-tint"
            >
              {allChips ? "Show the busiest only" : `Show all ${feed.transitions.length} kinds of change`}
            </button>
          ) : null}{" "}
              </div>
            </PhonePart>
          ) : null}{" "}
          <p className="text-base text-soft" aria-live="polite">
            {/* TRUE WITH THE SCRIPT BROKEN, TOO. This branch is what the
                prerendered HTML carries, and it is also what a reader with no
                JavaScript keeps: the sentence therefore says what is on screen
                and what the controls need, rather than promising a load that
                may never happen. */}
            {!ready ? (
              <>
                Showing the first {formatInt(loaded)} of{" "}
                {formatInt(feed.total)} changes observed {when}.
                Search and filters read the whole day, so they switch on once the
                rest of it has loaded. A column you sort by now sorts the whole day
                as it arrives.
                {failed ? (
                  <>
                    {" "}That request didn&apos;t come back. {failure?.message}{" "}
                    <button type="button" onClick={retry} className="font-bold link">
                      Try again
                    </button>
                  </>
                ) : null}
              </>
            ) : (
              <>
                {formatInt(matchedCount)}{" "}
                {matchedCount === 1 ? "change" : "changes"}
                {filtering ? ` of ${formatInt(feed.total)}` : ""} {when}
                {matchedCount > pageSize
                  ? `. Rows ${formatInt(start + 1)} to ${formatInt(start + rows.length)}.`
                  : "."}
              </>
            )}
          </p>
          {!single && plan.left > 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-soft">
              These are the newest {formatInt(plan.dates.length)} days of the range that hold a change.{" "}
              {formatInt(plan.left)} earlier {plan.left === 1 ? "day isn't" : "days aren't"} loaded. Pick a shorter
              range to see {plan.left === 1 ? "it" : "them"}.
            </p>
          ) : null}
          {capped ? (
            <p className="mt-2 text-sm leading-relaxed text-soft">
              {single ? "This day holds" : "These days hold"} {formatInt(feed.total)} changes and the feed
              carries the first {formatInt(loaded)} of them
              {single ? "" : " (up to 5,000 a day)"}, ordered by employer.
              Search and sorting cover the loaded rows.
            </p>
          ) : null}
          {/* THE EXCLUSIONS ARE PER DAY, SO THEY LIVE HERE AND NOT ON THE PAGE.
              Rendered once on the server they would keep describing the day the
              page was built for while the reader looked at a different one, and
              a disclosure that names the wrong day is worse than none. */}
          {feed.expiriesExcluded > 0 || feed.bulkExcluded > 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-soft">
              Left out of that count:{" "}
              {feed.expiriesExcluded > 0 ? (
                <>
                  {formatInt(feed.expiriesExcluded)}<KeepWhole>{" certifications whose 180-day I-140 window lapsed, because a clock running out isn't DOL acting on a case"}</KeepWhole>
                </>
              ) : null}
              {feed.expiriesExcluded > 0 && feed.bulkExcluded > 0 ? "; " : ""}
              {feed.bulkExcluded > 0 ? (
                <>
                  {formatInt(feed.bulkExcluded)} rows written under a single timestamp
                  carrying more than 5,000 changes, which is a scan catching up
                  on months of history rather than a day of adjudication
                </>
              ) : null}
              .
            </p>
          ) : null}
          {matchedCount === 0 && ready ? (
            <div className="mt-4 bg-tint p-4 text-base border-2 border-border">
              {feed.total === 0 ? (
                // Nothing to filter: the days themselves hold no change. Saying "clear the filters" here told a
                // reader with no filter on to bring back rows that don't exist.
                <p>{nothingRecorded(when, single ? feed.date : null, ceiling)}</p>
              ) : (
                <p>
                  Nothing {when} matches that. {single ? "The day itself holds" : "These days hold"}{" "}
                  {formatInt(feed.total)} changes, so clearing the filters will bring them back.
                </p>
              )}{" "}
              <DidYouMean className="mt-3" suggestions={nameSuggestions} />
            </div>
          ) : (
            // The next page on its way: the rows in hand stay, dimmed, until it lands.
            <div aria-busy={observedBusy ? true : undefined} className={observedBusy ? "opacity-60" : undefined}>
              <ChangeTable
                rows={rows}
                showDay={!single}
                sort={sort}
                onSort={(k) => {
                  setSort((cur) => nextSort(cur, k, columns));
                  reset();
                }}
                caption={`Cases DOL moved ${when}, with the status each moved from and to`}
              />
            </div>
          )}
          {pages > 1 ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={NAV}
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>{" "}
              <span className="text-sm font-bold">
                Page {formatInt(current + 1)} of {formatInt(pages)}
              </span>{" "}
              <button
                type="button"
                className={NAV}
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : failed ? (
        <RequestFailed
          what={single ? "That day" : "One of those days"}
          failure={failure}
          onRetry={retry}
          after="The other days still work."
          className="mt-6 bg-tint p-4 border-2 border-border"
        />
      ) : !single && plan.dates.length === 0 ? (
        <p className="mt-6 bg-tint p-4 text-base border-2 border-border">
          Our check recorded no change between {longDate(observedRange?.from ?? range.from)} and{" "}
          {longDate(observedRange?.to ?? range.to)}. That&apos;s a real answer. Nothing is missing.
        </p>
      ) : (
        <p className="mt-6 text-base text-soft" role="status">
          {single ? "Loading that day's changes…" : `Loading ${formatInt(plan.dates.length)} days of changes…`}
        </p>
      )}
    </div>
  );
}
