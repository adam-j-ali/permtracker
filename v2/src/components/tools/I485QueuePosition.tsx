"use client";

/**
 * How many employment-based adjustment applications sit ahead of a priority
 * date, from USCIS's own monthly pending inventory.
 *
 * THE ANSWER IS A RANGE AND IT IS PRESENTED AS ONE. USCIS replaces any cell
 * holding 1 to 10 applications with the letter D, so an exact total is not
 * knowable from the release. Two figures of equal weight, a floor and a
 * ceiling, both arithmetically true. Resolving every D to its midpoint
 * invents a precision the source withheld. This is the
 * same discipline /perm-denial-risk applies when it refuses to blend its
 * factors into a single score.
 *
 * THE CERTAINTY BAR carries it: solid up to the floor, hatched across the span
 * USCIS refuses to resolve, scaled to the ceiling with NO empty track behind
 * it, so it cannot read as a progress meter. Its two ticks sit at the two
 * figures' own coordinates, which is the whole reason it is an axis and not a
 * decoration: a label away from its own coordinate names the wrong figure.
 *
 * WHAT THE COUNT DOES AND DOES NOT INCLUDE. An I-485 can only be filed once
 * the Dates for Filing chart reaches your priority date, so the inventory is
 * the filed cohort, not the eligible one. Anyone AHEAD of you is past that
 * same gate by definition and is counted. Anyone eligible who has not filed
 * yet is not, and that is stated as a caveat and never quantified.
 *
 * Computation is client-side over the whole published table, which is how
 * every other calculator in this suite works. See `src/lib/i485/position.ts`.
 */

import { Fragment, useCallback, useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { UsersIcon, CaretDownIcon } from "@phosphor-icons/react";

import { pairKey,
  certaintySplit,
  computeI485Position,
  type I485CellTable,
} from "@/lib/i485/position";
import { formatAsOf, formatAsOfShort, formatMonth } from "@/lib/dolFormat";
import { bulletinCheckSentence, type BulletinCheck } from "@/lib/bulletinCheck";
import { scenarioMonths } from "@/lib/bulletinNext";
import { monthsToReach, type PaceBasis } from "@/lib/perm";
import { ChartTips } from "@/components/data/ChartTips";
import { ListPages } from "@/components/ui/list-pages";
import { Label } from "@/components/ui/label";
import { CaveatBox } from "@/components/ui/note";
import { cn } from "@/lib/utils";
import { formatCompact, formatInt } from "@/lib/format";
import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { buttonVariants } from "@/components/ui/button";
import { MONTH_NAMES } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { I485ReleaseChange } from "@/components/tools/I485ReleaseChange";
import { lineChange, type I485ChangeTable } from "@/lib/i485/change";
import { PlaceSelectionNote, usePlaceInLine } from "@/components/tools/placeInLine/PlaceInLineContext";
import { PLACE_IN_LINE_PATH, PLACE_SECTION, countryKeyOf, i485LineOf } from "@/lib/placeInLine";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
import { AMOUNT_TEXT_MAX } from "@convex/lib/validation";

export interface I485QueuePositionProps {
  /** How the past-pace arithmetic held on past bulletins (scripts/backtest_bulletin.py). */
  check?: BulletinCheck | null;
  cells: I485CellTable;
  options: readonly { country: string; categories: readonly string[] }[];
  /** USCIS's own as-of date for the release, `YYYY-MM-DD`. */
  asOf: string | null;
  /** Counted pending inventory per release, oldest first, split by USCIS's two pending statuses. */
  trend: readonly { asOf: string; total: number; available?: number; awaiting?: number }[];
  /** The two newest releases by priority-date year, for "since the last release" (`src/lib/i485/change.ts`). */
  change?: I485ChangeTable | null;
  /**
   * The measured final-action pace per `country|category` pair (USCIS
   * spellings), from the bulletin archive. Feeds the one "when" line the tool
   * prints: the gap between the cutoff and the reader's date divided by how
   * fast that cutoff moved over the window, with the window and its
   * retrogressions printed beside it. Withheld when the category is current,
   * shut, or did not advance.
   */
  pace?: Record<string, PaceBasis> | null;
  /**
   * The newest Dates for Filing chart, `{ EB1: { india: "15JAN15", ... } }`.
   *
   * Explains the state most visitors land in. Someone holding a 2019 priority
   * date is beyond what USCIS publishes BECAUSE filing has not opened for them
   * yet, and that is an answer rather than a dead end.
   */
  filingChart?: Record<string, Partial<Record<string, string>>> | null;
  /** Which bulletin that chart came from, `YYYY-MM`. */
  filingChartMonth?: string | null;
  className?: string;
}

/**
 * USCIS reports the code; the reader needs the preference category.
 *
 * Declared in PREFERENCE ORDER, which is also the order the selects use: the
 * source sorts alphabetically by code, which put "Certain religious worker"
 * above EB-1 and stranded EW-3 behind four EB-5 set-asides on a site whose
 * traffic is almost entirely EB-2 and EB-3.
 *
 * Labels are kept short because the select is a real constraint: the longest
 * string was the DEFAULT selection and it overflowed its control at every
 * breakpoint. The preference number is what identifies the category; the
 * qualifier only has to disambiguate it.
 */
const CATEGORY_LABELS: Record<string, string> = {
  EB1: "EB-1 priority worker",
  EB2: "EB-2 advanced degree",
  EB3: "EB-3 skilled worker",
  EW3: "EW-3 other worker",
  EB4: "EB-4 special immigrant",
  CRW: "Religious worker",
  EB5U: "EB-5 unreserved",
  EB5R: "EB-5 rural",
  EB5HU: "EB-5 high unemployment",
  EB5I: "EB-5 infrastructure",
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS);

/**
 * The years the form offers, deliberately WIDER than any one category's
 * published span.
 *
 * Clamping to the selected pair's coverage would make the out-of-range answer
 * unreachable, and that answer is the one most visitors need: India's EB-2 and
 * EB-3 inventories stop at priority-date year 2015, so someone holding a 2019
 * date has to be able to select 2019 and be told what that means.
 */
const FIRST_YEAR = 2006;

const SELECT_CLASS =
  `mt-2 block w-full ${FIELD_BOX}`;
const EYEBROW_CLASS =
  "text-sm font-semibold text-muted-foreground";

function label(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

/** Preference order, not the source's alphabetical-by-code order. */
function sortCategories(codes: readonly string[]): string[] {
  return [...codes].sort(
    (a, b) =>
      (CATEGORY_ORDER.indexOf(a) + 1 || 99) - (CATEGORY_ORDER.indexOf(b) + 1 || 99),
  );
}

/** `15JAN15` to `2015-01-15`. The bulletin's own two-digit-year format. */
function parseFilingDate(cell: string | undefined): string | null {
  const m = /^(\d{2})([A-Z]{3})(\d{2})$/.exec((cell ?? "").trim().toUpperCase());
  if (!m) return null;
  const idx = MONTH_NAMES.findIndex((x) => x.slice(0, 3).toUpperCase() === m[2]);
  if (idx < 0) return null;
  // The bulletin has published two-digit years since long before any priority
  // date this tool can offer, so the 2000s window needs no era heuristic.
  return `20${m[3]}-${String(idx + 1).padStart(2, "0")}-${m[1]}`;
}

export function I485QueuePosition({
  cells,
  options,
  asOf,
  trend,
  change = null,
  filingChart,
  filingChartMonth,
  pace,
  check = null,
  className,
}: I485QueuePositionProps) {
  const countryId = useId();
  const categoryId = useId();
  const yearId = useId();
  const monthId = useId();
  const router = useRouter();
  const params = useUrlSearchParams();
  // On the place-in-line page the line and the date are asked once, at the top, and the URL is that page's to keep.
  const linked = usePlaceInLine();
  const shared = linked ? i485LineOf(linked.category, linked.country) : null;
  const sharedDate = linked && /^\d{4}-\d{2}-\d{2}$/.test(linked.priorityDate) ? linked.priorityDate : null;

  // A priority date cannot be later than the release that is answering about
  // it, so the last offerable month is the release's own. Without this the
  // form offers December 2026 against an August 2026 release: a date that
  // cannot exist yet, answered with a panel that never says so.
  const [lastYear, lastMonth] = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(asOf ?? "");
    return m ? [Number(m[1]), Number(m[2])] : [new Date().getUTCFullYear(), 12];
  }, [asOf]);

  const years = useMemo(
    () => Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => lastYear - i),
    [lastYear],
  );

  // India EB2 is the default because it is the queue this site's readers are
  // in: PERM filers are overwhelmingly EB-2 and EB-3, and India is the backlog
  // they arrive asking about. 2013 sits inside its published span, so the tool
  // opens on a real answer rather than on its own out-of-range state.
  const [ownCountry, setCountry] = useState(
    () =>
      params.get("country") ||
      options.find((o) => o.country === "India")?.country ||
      options[0]?.country ||
      "",
  );
  const [ownCategory, setCategory] = useState(() => params.get("category") || "EB2");
  const [ownYear, setYear] = useState(() => Number(params.get("year")) || 2013);
  const [ownMonth, setMonth] = useState(() => Number(params.get("month")) || 1);
  const country = shared ? shared.country : ownCountry;
  const category = shared ? shared.category : ownCategory;
  const year = sharedDate ? Number(sharedDate.slice(0, 4)) : ownYear;
  const month = sharedDate ? Number(sharedDate.slice(5, 7)) : ownMonth;

  const categories = useMemo(
    () => sortCategories(options.find((o) => o.country === country)?.categories ?? []),
    [options, country],
  );

  // Countries do not all publish the same categories, so a country change can
  // strand the selected one. Resolved at render rather than in an effect: the
  // fallback is what gets computed AND what the select shows, so the two
  // cannot disagree for a frame. The list is in preference order, so the
  // fallback is now the lowest preference number rather than whichever code
  // sorted first alphabetically.
  const activeCategory = categories.includes(category) ? category : (categories[0] ?? "");
  // The shared selection never falls back to another line: a line USCIS doesn't publish for a country is said so.
  const unpublished = linked !== null && !categories.includes(category);
  const awaitingDate = linked !== null && sharedDate === null;

  // The whole selection lives in the URL, so a position can be bookmarked,
  // filed in a case note, or sent to a client. An attorney checking five
  // clients could not do any of that before.
  useEffect(() => {
    if (linked) return;
    const next = new URLSearchParams(Array.from(params.entries()));
    next.set("country", country);
    next.set("category", activeCategory);
    next.set("year", String(year));
    next.set("month", String(month));
    if (next.toString() !== params.toString()) {
      router.replace(`?${next.toString()}`, { scroll: false });
    }
  }, [country, activeCategory, year, month, params, router, linked]);

  const clampedMonth = year === lastYear ? Math.min(month, lastMonth) : month;

  const position = useMemo(
    () => computeI485Position(cells, country, activeCategory, year, clampedMonth),
    [cells, country, activeCategory, year, clampedMonth],
  );

  const asOfLabel = formatAsOf(asOf);

  /** Releases that counted a line at under half of both neighbours (`lineChange`'s rule), named under the chart. */
  const oddCounts = useMemo(() => {
    if (!change) return [];
    const by = new Map<string, Set<string>>();
    for (const key of Object.keys(change.lines)) {
      const [c, cat] = key.split("|");
      const odd = c && cat ? lineChange(change, c, cat)?.oddRelease : null;
      if (odd && cat) (by.get(odd) ?? by.set(odd, new Set()).get(odd)!).add(label(cat));
    }
    return [...by].map(([asOf, lines]) => ({ asOf, lines: [...lines].sort().join(" and ") }));
  }, [change]);

  /** The Dates for Filing cutoff for this pair, when the bulletin carries one. */
  const filing = useMemo(() => {
    const key = countryKeyOf(country);
    const cell = key ? filingChart?.[activeCategory]?.[key] : undefined;
    if (!cell) return null;
    const trimmed = cell.trim().toUpperCase();
    if (trimmed === "C") return { kind: "current" as const };
    if (trimmed === "U") return { kind: "unavailable" as const };
    const iso = parseFilingDate(cell);
    return iso ? { kind: "date" as const, iso } : null;
  }, [filingChart, country, activeCategory]);

  const notYetFilable =
    filing?.kind === "date" &&
    `${year}-${String(clampedMonth).padStart(2, "0")}-01` > filing.iso;

  const restated = `${country}, ${label(activeCategory)}, ${MONTH_NAMES[clampedMonth - 1]} ${year}`;

  const setQuery = useCallback((next: Partial<{ country: string; category: string; year: number; month: number }>) => {
    if (next.country !== undefined) setCountry(next.country);
    if (next.category !== undefined) setCategory(next.category);
    if (next.year !== undefined) setYear(next.year);
    if (next.month !== undefined) setMonth(next.month);
  }, []);

  if (unpublished || (linked && !position)) {
    return (
      <div className={cn("object p-6 sm:p-8", className)}>
        <h2 className={SECTION_TITLE}>
          <KeepWhole>{"I-485s pending ahead of you"}</KeepWhole>
        </h2>{" "}
        <PlaceSelectionNote linkOnly className="mt-3" />{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          {`USCIS's pending inventory${asOfLabel ? ` of ${asOfLabel}` : ""} carries no applications in this line for this country, so there's nothing to count ahead of a date.`}
        </p>
      </div>
    );
  }

  if (!position) {
    // The deploy-skew window: a frontend live before its data, or a release
    // that dropped a pair. Never a bad selection, since the options come from
    // the same release as the cells.
    return (
      <div className={cn("object p-6 sm:p-8", className)}>
        <p className="text-base leading-relaxed">
          USCIS’s pending inventory for this category is being fetched. Until
          it lands,{" "}
          <a
            href="https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data"
            className="link"
            target="_blank"
            rel="noopener noreferrer"
          >
            USCIS publishes it directly
          </a>
          .
        </p>
      </div>
    );
  }

  const split = certaintySplit(position);
  // "Prior Years" means before the line's own first published year: 2006 on India's EB-2 and EB-3 sheet, 2017 on every
  // other (Dec 2 2026: the rest of the world's EB-2 read "before 2006").
  const firstPublished = Math.min(
    ...(cells[pairKey(country, activeCategory)] ?? []).map((c) => c[0]).filter((y) => y > 0),
  );
  const coverageLabel =
    position.coverage.earliest === 0
      ? `before ${Number.isFinite(firstPublished) ? firstPublished : FIRST_YEAR} through ${position.coverage.latest}`
      : `${position.coverage.earliest} through ${position.coverage.latest}`;
  const latestPublishedLabel = `${MONTH_NAMES[position.latestPublished[1] - 1]} ${position.latestPublished[0]}`;
  // The low tick's label is dropped, never its tick, when it would run into
  // the high one. The coordinate stays visible either way.
  const showLowLabel = split.solid < 72;

  return (
    <div className={cn("object", className)}>
      <div className="border-b-2 border-border p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <UsersIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <h2 className={SECTION_TITLE}>
            <KeepWhole>{"I-485s pending ahead of you"}</KeepWhole>
          </h2>
        </div>{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Employment-based adjustment applications USCIS had pending with a
          priority date earlier than yours
          {asOfLabel ? `, as of ${asOfLabel}` : ""}.
        </p>{" "}
        <PlaceSelectionNote linkOnly className="mt-2" />{" "}

        {linked ? null : (
        <div className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor={countryId} className="text-sm font-bold">
              Country of chargeability
            </Label>
            <select
              id={countryId}
              value={country}
              onChange={(e) => setQuery({ country: e.target.value })}
              className={SELECT_CLASS}
            >
              {options.map((o) => (
                <option key={o.country} value={o.country}>
                  {o.country}
                </option>
              ))}
            </select>{" "}
            <p className="mt-1 text-sm text-muted-foreground">
              Usually where you were born. Born somewhere other than your spouse and immigrating together? You can
              usually use your spouse&apos;s country.
            </p>
          </div>
          <div>
            <Label htmlFor={categoryId} className="text-sm font-bold">
              Preference category
            </Label>
            <select
              id={categoryId}
              value={activeCategory}
              onChange={(e) => setQuery({ category: e.target.value })}
              className={SELECT_CLASS}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor={yearId} className="text-sm font-bold">
              Priority date year
            </Label>
            <select
              id={yearId}
              value={year}
              onChange={(e) => setQuery({ year: Number(e.target.value) })}
              className={SELECT_CLASS}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor={monthId} className="text-sm font-bold">
              Priority date month
            </Label>
            <select
              id={monthId}
              value={clampedMonth}
              onChange={(e) => setQuery({ month: Number(e.target.value) })}
              className={SELECT_CLASS}
            >
              {MONTH_NAMES.filter((_, i) => year < lastYear || i + 1 <= lastMonth).map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
        )}
      </div>

      {awaitingDate ? (
        // The whole line stands on its own; the place in it waits for the date asked at the top.
        <div className="border-b-2 border-border p-6 sm:p-8">
          <p className={EYEBROW_CLASS}>{`${country}, ${label(activeCategory)}`}</p>{" "}
          <p className="mt-2 font-heading text-3xl font-bold leading-none tabular-nums">
            {position.categorySuppressedCells > 0
              ? `${position.categoryLow.toLocaleString("en-US")} to ${position.categoryHigh.toLocaleString("en-US")}`
              : position.categoryLow.toLocaleString("en-US")}
          </p>{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            {label(activeCategory)} applications pending for {country}, at every priority date USCIS publishes,{" "}
            {coverageLabel}. Add your priority date at the top and this counts the ones ahead of it and behind it.
          </p>
        </div>
      ) : position.beyondPublished ? (
        /*
         * The out-of-range answer REPLACES the figures rather than warning
         * above them. There is no number being withheld: USCIS publishes no
         * cell at this priority date, so a position inside the queue does not
         * exist and a greyed-out bar would imply one did.
         *
         * It is also the MODAL state, because today's PERM filer holds a
         * 2019-2023 priority date, so it is a neutral result surface and its
         * heading is the data-coverage fact rather than a verdict about the
         * reader. It was bg-muted under a warning triangle, which styled the
         * ordinary case as an error.
         */
        <div className="border-b-2 border-border p-6 sm:p-8">
          <p className={EYEBROW_CLASS}>{restated}</p>{" "}
          <h3 className="mt-2 font-heading text-2xl font-bold leading-tight">
            USCIS doesn’t publish this queue past {latestPublishedLabel}
          </h3>{" "}
          {notYetFilable && filing?.kind === "date" ? (
            <p className="mt-3 text-base leading-relaxed text-soft">
              Filing hasn’t opened for this priority date yet. The Dates for
              Filing chart for {label(activeCategory)}, {country} stands at{" "}
              {formatAsOf(filing.iso)}
              {filingChartMonth ? ` in the ${formatMonth(filingChartMonth)} bulletin` : ""}<KeepWhole>{", and an I-485 can only be filed once that chart reaches your priority date. So nobody at your date has filed one, which is why USCIS publishes no inventory for it."}</KeepWhole>{" "}
              <a
                href={linked ? `#${PLACE_SECTION.bulletin}` : `${PLACE_IN_LINE_PATH}#${PLACE_SECTION.bulletin}`}
                className="link"
              >
                Track that cutoff
              </a>
              .
            </p>
          ) : (
            <p className="mt-3 text-base leading-relaxed text-soft">
              Every application the release carries has an earlier priority date
              than yours, so all{" "}
              {position.categoryLow.toLocaleString("en-US")}
              {position.categorySuppressedCells > 0
                ? ` to ${position.categoryHigh.toLocaleString("en-US")}`
                : ""}{" "}
              of them sit in front of it.
            </p>
          )}{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            It doesn’t mean nobody is behind you. USCIS reports this
            category by priority-date year from {coverageLabel} and stops there,
            so applications filed with later dates aren’t in the release at
            all and this page can’t count them.
          </p>
        </div>
      ) : (
        <>
          <div className="border-b-2 border-border p-6 sm:p-8">
            <p className={EYEBROW_CLASS}>{restated}</p>{" "}
            {position.exact ? (
              /* USCIS suppressed nothing in this span, so the floor and the
                 ceiling agree and the reader is owed one number rather than
                 the same value printed twice under two different words. */
              <div className="mt-4">
                <p className={EYEBROW_CLASS}>Ahead of you</p>{" "}
                <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">
                  {position.low.toLocaleString("en-US")}
                </p>{" "}
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                  Exact. USCIS suppressed no cell in this span, so every
                  application it holds ahead of your priority date is counted
                  individually.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <p className={EYEBROW_CLASS}>At least</p>{" "}
                    <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">
                      {position.low.toLocaleString("en-US")}
                    </p>
                  </div>{" "}
                  <div>
                    <p className={EYEBROW_CLASS}>At most</p>{" "}
                    <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">
                      {position.high.toLocaleString("en-US")}
                    </p>
                  </div>
                </div>{" "}

                {(() => {
                  const cell = pace?.[pairKey(country, activeCategory)];
                  const reach = cell
                    ? monthsToReach(cell, `${year}-${String(clampedMonth).padStart(2, "0")}-01`)
                    : null;
                  if (!cell) return null;
                  if (!reach) {
                    return (
                      <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
                        No pace to divide by: over the archived window this category was{" "}
                        {cell.latest.kind === "current" ? "current" : cell.latest.kind === "unavailable" ? "unavailable" : "not advancing"}, so no months-to-reach figure is printed.
                      </p>
                    );
                  }
                  return (
                    <p className="mt-5 text-base leading-relaxed text-soft">
                      {reach.months === 0 ? (
                        <>The final action cutoff is already past this priority date.</>
                      ) : (
                        <>
                          At the pace the final action cutoff moved over the last {reach.basis.spanMonths} months
                          ({Math.round(reach.basis.movedDays / reach.basis.spanMonths)} days per calendar month), it would reach this date in about{" "}
                          <strong className="font-semibold">{reach.months >= 24 ? `${(reach.months / 12).toFixed(1)} years` : `${reach.months} months`}</strong>.
                          {reach.basis.retrogressions > 0 ? ` It retrogressed ${reach.basis.retrogressions} ${reach.basis.retrogressions === 1 ? "time" : "times"} inside that window, so this is only arithmetic. It isn't a promise.` : " That's arithmetic over a closed window. It isn't a promise."}
                          {(() => {
                            const tested = bulletinCheckSentence(check, reach.gapDays);
                            return tested ? <> {tested}</> : null;
                          })()}
                        </>
                      )}
                    </p>
                  );
                })()}{" "}
                <SupplyScenario low={position.low} high={position.high} />{" "}
                {/* The certainty bar, as an axis. Scaled to the ceiling, no
                    empty track, and both ticks at their own coordinates. */}
                <ChartTips label="Applications ahead, counted and withheld" className="mt-6">
                  <div
                    className="flex h-10 w-full overflow-hidden border-input border"
                    role="img"
                    aria-label={`Between ${position.low.toLocaleString("en-US")} and ${position.high.toLocaleString("en-US")} applications are ahead. ${position.counted.toLocaleString("en-US")} are counted individually and ${position.suppressedCells.toLocaleString("en-US")} cells were withheld by USCIS.`}
                  >
                    <div
                      className="h-full border-r-2 border-data-good-ink bg-primary"
                      style={{ width: `${split.solid}%` }}
                      data-tip={`At least ${position.low.toLocaleString("en-US")} ahead\n${position.counted.toLocaleString("en-US")} published individually`}
                    />
                    {/* Texture as well as a second colour, so the two segments
                        stay apart without relying on hue: a yellow hatch on the
                        soft waiting ground (round 3: no grey in charts). */}
                    <div
                      className="h-full bg-soft-wait bg-hatch-reverse text-data-warn"
                      data-tip={`Up to ${position.high.toLocaleString("en-US")} ahead\n${position.suppressedCells.toLocaleString("en-US")} ${position.suppressedCells === 1 ? "cell" : "cells"} withheld by USCIS, 1 to 10 applications each`}
                      style={{ width: `${split.hatched}%` }}
                    />
                  </div>
                  {/* Ticks carry the two figures at the coordinates they
                      actually occupy. A label parked at a fixed edge while its
                      value sits elsewhere is the defect this repo already
                      booked on the deadline diagram. */}
                  <div className="relative h-9" aria-hidden="true">
                    <span
                      className="absolute top-0 h-2 w-0.5 bg-input"
                      style={{ left: `${split.solid}%` }}
                    />
                    {showLowLabel ? (
                      <span
                        className="absolute top-3 -translate-x-1/2 whitespace-nowrap font-mono text-sm tabular-nums text-muted-foreground"
                        style={{ left: `${split.solid}%` }}
                      >
                        {position.low.toLocaleString("en-US")}
                      </span>
                    ) : null}{" "}
                    <span className="absolute right-0 top-0 h-2 w-0.5 bg-input" />
                    <span className="absolute right-0 top-3 whitespace-nowrap font-mono text-sm tabular-nums text-muted-foreground">
                      {position.high.toLocaleString("en-US")}
                    </span>{" "}
                  </div>{" "}
                </ChartTips>
                <p className="mt-1 text-base leading-relaxed text-muted-foreground">
                  <strong>{position.counted.toLocaleString("en-US")}</strong>{" "}
                  {position.counted === 1 ? "application is" : "applications are"}{" "}
                  published individually. USCIS withheld another{" "}
                  <strong>{position.suppressedCells.toLocaleString("en-US")}</strong>{" "}
                  {position.suppressedCells === 1 ? "cell" : "cells"}, each holding
                  between 1 and 10 applications, which is where the gap between the
                  two figures comes from.
                </p>
              </>
            )}
          </div>

{" "}
          <div className="grid grid-cols-1 gap-px [&>*]:min-w-0 border-b-2 border-border bg-border sm:grid-cols-2">
            <div className="bg-card p-6 sm:p-8">
              <p className={EYEBROW_CLASS}>Behind you</p>{" "}
              <p className="mt-2 font-heading text-3xl font-bold leading-none tabular-nums">
                {position.behindLow === position.behindHigh
                  ? position.behindLow.toLocaleString("en-US")
                  : `${position.behindLow.toLocaleString("en-US")} to ${position.behindHigh.toLocaleString("en-US")}`}
              </p>{" "}
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                Applications the release carries with a later priority date than
                yours. Anyone who hasn’t filed yet isn’t in this figure.
              </p>
            </div>{" "}
            <div className="bg-sage p-6 sm:p-8">
              <p className={EYEBROW_CLASS}>The whole category</p>{" "}
              <p className="mt-2 font-heading text-3xl font-bold leading-none tabular-nums">
                {position.categorySuppressedCells > 0
                  ? `${position.categoryLow.toLocaleString("en-US")} to ${position.categoryHigh.toLocaleString("en-US")}`
                  : position.categoryLow.toLocaleString("en-US")}
              </p>{" "}
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                {label(activeCategory)} applications pending for {country}, at
                every priority date USCIS publishes, {coverageLabel}.
                {position.categoryCounted === 0
                  ? " USCIS withheld every cell in this category, so its size is only knowable as a range."
                  : ""}
              </p>
            </div>
          </div>{" "}
        </>
      )}{" "}

      {change ? (
        <I485ReleaseChange change={change} country={country} category={activeCategory} categoryLabel={label(activeCategory)} />
      ) : null}{" "}

      {trend.length > 1 ? (
        <div className="border-b-2 border-border p-6 sm:p-8">
          <h3 className="font-heading text-lg font-bold">
            The whole pending inventory, release by release
          </h3>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Every employment-based adjustment application USCIS reports as
            pending, across all countries and categories, so this is the system
            rather than your own queue. Counted cells only, which makes each
            figure a floor.
          </p>
          <InventoryYears trend={trend} />{" "}
          <FinePrint summary="Every release, one by one" className="mt-4">
          {(() => {
            const max = Math.max(...trend.map((x) => x.total));
            return (
              <ChartTips label="Employment I-485s pending, release by release" className="mt-6">
              <ol id="i485-releases" className="space-y-2">
                {[...trend].reverse().map((t) => (
                  // Mapped siblings arrive with nothing between them, so the
                  // rows read as one glued run to any extractor.
                  <Fragment key={t.asOf}>
                    {" "}
                    <li
                      data-tip={[
                        formatAsOf(t.asOf),
                        `${t.total.toLocaleString("en-US")} pending`,
                        t.available != null ? `${t.available.toLocaleString("en-US")} with a visa number available` : null,
                        t.awaiting != null ? `${t.awaiting.toLocaleString("en-US")} awaiting a visa number` : null,
                      ]
                        .filter(Boolean)
                        .join("\n")}
                      className="grid grid-cols-[5.5rem_1fr_5rem] items-center gap-3 [&>*]:min-w-0 sm:grid-cols-[9rem_1fr_6rem]"
                    >
                      {/* One string at every width. A responsive pair of spans
                          puts BOTH forms in textContent, so an extractor reads
                          "Aug 5, 2026August 5, 2026", and the long form
                          truncates in the 88px track below 640px anyway. The
                          short form fits everywhere and says the same thing. */}
                      <span className="truncate text-sm text-muted-foreground">
                        {formatAsOfShort(t.asOf)}
                      </span>{" "}
                      <span className="flex h-6 w-full border-input bg-sage border">
                        <span
                          className="block h-full bg-chart-green"
                          style={{ width: `${Math.max(((t.available ?? t.total) / max) * 100, 1)}%` }}
                        />{" "}
                        <span
                          className="block h-full bg-chart-yellow"
                          style={{ width: `${Math.max(((t.awaiting ?? 0) / max) * 100, 0)}%` }}
                        />
                      </span>{" "}
                      <span className="text-right text-sm tabular-nums">
                        {t.total.toLocaleString("en-US")}
                      </span>
                    </li>
                  </Fragment>
                ))}
              </ol>
              </ChartTips>
            );
          })()}{" "}
          <ListPages listId="i485-releases" total={trend.length} perPage={25} phonePerPage={10} paramKey="releases" noun="releases" />
          </FinePrint>{" "}
          <p className="mt-4 text-sm text-muted-foreground">
            Each release counts what was pending that day, so a month moves with both
            new filings and decisions. Releases USCIS no longer lists come from the Internet Archive&apos;s copies of its
            files.
          </p>{" "}
          {oddCounts.length ? (
            <p className="mt-3 border-l-4 border-data-warn pl-3 text-base leading-relaxed">
              {oddCounts.map((o) => `USCIS's ${formatAsOf(o.asOf)} file counted far fewer ${o.lines} applications than the files before and after it`).join(". ")}
              , so that release&apos;s dip is mostly how USCIS counted that month.
            </p>
          ) : null}
        </div>
      ) : null}{" "}

      <div className="p-6 sm:p-8">
        {/* The site's caveat box (round 3, Oct 15 2026: a grey panel read as a
            wall). The one that matters most stays in view; the rest fold. */}
        <CaveatBox title={<span role="heading" aria-level={3}>What this can’t tell you</span>}>
            <p className="text-base leading-relaxed">{LIMITS[0]}</p>{" "}
            <details className="group mt-3">
              <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden">
                {LIMITS.length - 1} more limits{" "}
                <CaretDownIcon aria-hidden="true" className="size-4 shrink-0 fold-caret" />
              </summary>{" "}
              <ul className="mt-2 space-y-2">
                {LIMITS.slice(1).map((c) => (
                  <Fragment key={c}>
                    {" "}
                    <li className="text-base leading-relaxed">
                      {c}
                    </li>
                  </Fragment>
                ))}
              </ul>
            </details>{" "}
            {asOfLabel ? (
              <p className="mt-4 text-sm text-muted-foreground">
                USCIS employment-based pending inventory, as of {asOfLabel}.
              </p>
            ) : null}
        </CaveatBox>
      </div>
    </div>
  );
}

/** The newest release of each year: the line a reader follows, with USCIS's two statuses named on a key. */
function InventoryYears({ trend }: { trend: readonly { asOf: string; total: number; available?: number; awaiting?: number }[] }) {
  const newest = new Map<string, (typeof trend)[number]>();
  for (const t of trend) newest.set(t.asOf.slice(0, 4), t);
  const years = [...newest.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const last = years[years.length - 1]![1];
  return (
    <>
      <p className="mt-4 text-lg font-semibold leading-relaxed">
        {`${formatInt(last.total)} applications were pending on ${formatAsOf(last.asOf)}, against ${formatInt(years[0]![1].total)} on ${formatAsOf(years[0]![1].asOf)}.`}
      </p>{" "}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 bg-chart-green" />
          {"A visa number is available (USCIS's part) "}
        </li>{" "}
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 bg-chart-yellow" />
          {"Waiting for a visa number (the bulletin's part)"}
        </li>
      </ul>{" "}
      <ColumnChart
        className="mt-3 max-w-3xl"
        height="h-48"
        label="Employment I-485s pending at the newest release of each year"
        unit="Pending"
        showMax={false}
        first={years[0]![0]}
        last={formatAsOfShort(last.asOf) ?? ""}
        columns={years.map(([year, t]) => {
          const available = t.available ?? t.total;
          return {
            key: year,
            label: formatAsOf(t.asOf) ?? year,
            value: t.total,
            top: formatCompact(t.total),
            parts: [
              { value: available, fill: "bg-chart-green", label: "A visa number is available" },
              { value: t.awaiting ?? 0, fill: "bg-chart-yellow", label: "Waiting for a visa number" },
            ],
            tip: [formatAsOf(t.asOf), `${formatInt(t.total)} pending`, t.awaiting != null ? `${formatInt(t.awaiting)} awaiting a visa number` : null].filter(Boolean).join("\n"),
          };
        })}
      />
    </>
  );
}

/** What the inventory can't say, the first kept in view. */
const LIMITS = [
  "When you'll be reached. That depends on how many visa numbers your category and country receive, which the visa bulletin governs and this inventory doesn't.",
  "This counts applications already filed. Someone with an earlier priority date who could file and hasn't is ahead of you and isn't in this figure, and USCIS publishes nothing that would size that group.",
  "The queue is a snapshot taken once a month. Applications ahead of you leave it by being approved, denied or withdrawn, and new ones can arrive with earlier priority dates when someone transfers an approved petition.",
  "Every family member files their own adjustment application, so a household appears here more than once. These are counts of applications.",
  `Priority dates earlier than ${FIRST_YEAR} sit in a single "prior years" column, so a date before then counts as the front of the queue.`,
];

/**
 * "If the supply were": the reader picks a number of visas a year and the
 * queue ahead is divided by it. Rather than low, base and high scenarios with
 * the supply chosen for the reader, the supply is the reader's own input, the
 * anchors are the statute's figures rather than anyone's expectation, and
 * the result says what it assumes.
 */
const SUPPLY_ANCHORS = [
  { label: "7% of one category", value: 2803, note: "7% of the 40,040 a category gets from the 140,000 floor, the rule of thumb many trackers use as a floor" },
  { label: "Per-country cap", value: 25620, note: "the statutory 7% of the 366,000 family and employment total, across every preference category" },
  { label: "A whole category", value: 40040, note: "28.6% of the 140,000 employment floor, before any unused family numbers are added" },
] as const;

function SupplyScenario({ low, high }: { low: number; high: number }) {
  const id = useId();
  const [supply, setSupply] = useState("");
  const perYear = Number(supply.replace(/[^0-9]/g, ""));
  const lo = scenarioMonths(low, perYear);
  const hi = scenarioMonths(high, perYear);
  const fmt = (m: number) => {
    if (m < 1) return "under a month";
    if (m >= 24) return `${(m / 12).toFixed(1)} years`;
    const r = Math.round(m);
    return `${r} ${r === 1 ? "month" : "months"}`;
  };
  return (
    <div className="mt-6 bg-sage p-4 sm:p-5 border-2 border-border">
      <p className="text-sm font-bold text-muted-foreground">
        If the supply were
      </p>{" "}
      <p className="mt-2 text-sm leading-relaxed text-soft">
        This is a scenario. Choose how many visas a year reach this line, and the queue ahead is divided by it.
        It isn&apos;t a forecast, because nobody publishes that supply in advance. The presets are the statute&apos;s figures.
      </p>{" "}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <Label htmlFor={id} className="text-sm font-bold">Numbers a year</Label>{" "}
          <input
            maxLength={AMOUNT_TEXT_MAX}
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={supply}
            onChange={(e) => setSupply(e.target.value)}
            placeholder="7,235"
            className="mt-1 block min-h-11 w-40 border-2 border-input bg-card px-3 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
        </div>{" "}
        {SUPPLY_ANCHORS.map((a) => (
          <Fragment key={a.value}>{" "}
            <button
              type="button"
              onClick={() => setSupply(String(a.value))}
              title={a.note}
              className={buttonVariants({ variant: "outline", size: "default" })}
            >
              {keepWhole(a.label)}: {formatInt(a.value)}
            </button>
          </Fragment>
        ))}
      </div>{" "}
      {lo !== null && hi !== null ? (
        <p className="mt-3 text-base leading-relaxed text-soft" aria-live="polite">
          At {formatInt(perYear)} a year, the {low === high ? formatInt(low) : `${formatInt(low)} to ${formatInt(high)}`} ahead
          would take about{" "}
          <strong className="font-semibold">{fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`}</strong>.
          That assumes every number goes to an applicant ahead of you and none to anyone
          behind, which is why it&apos;s a scenario.
        </p>
      ) : null}
    </div>
  );
}
