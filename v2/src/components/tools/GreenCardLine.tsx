"use client";

import { MoreText } from "@/components/data/MoreText";
import { Fragment, useEffect, useId, useMemo, useState } from "react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { FoldCaret } from "@/components/data/Fold";
import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { ChoiceRow } from "@/components/ui/choice-row";
import { bulletinCheckSentence, waitMarks, type BulletinCheck } from "@/lib/bulletinCheck";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import {
  FAMILY_SIZE,
  LINE_CATEGORIES,
  LINE_CATEGORY_LABEL,
  LINE_COUNTRIES,
  LINE_COUNTRY_LABEL,
  PERM_MONTHS_BEFORE_MEASURED,
  estimateLine,
  formatYears,
  rangeText,
  roundPeople,
  yearsText,
  type LineCategory,
  type LineSnapshot,
} from "@/lib/greenCardLine";
import { plausibleRange } from "@/lib/greenCardLineCompare";
import { monthsToReach, whenCurrent, type CountryKey, type PaceBasis, type WhenCurrent } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { DAYS_PER_MONTH_2DP } from "@/lib/time";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PlaceSelectionNote, usePlaceInLine } from "@/components/tools/placeInLine/PlaceInLineContext";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

const SELECT_CLASS =
  `mt-2 block w-full ${FIELD_BOX}`;
const EYEBROW_CLASS = "text-sm font-semibold text-muted-foreground";

// The line's number words live with its model (pure), so the place-in-line answer reads them on the server too.
export { formatYears, rangeText, roundPeople };

export interface GreenCardLineProps {
  snapshot: LineSnapshot;
  /** Bulletin pace per line, keyed `${category}|${country}` in bulletin keys. */
  pace: Record<string, PaceBasis>;
  /** The dates for filing chart's pace per line, keyed the same way: the month an I-485 can be filed. */
  filingPace?: Record<string, PaceBasis>;
  /** The newest bulletin month both paces end at, `YYYY-MM`; the months each chart should reach the date count from it. */
  paceMonth?: string | null;
  /** How the past-pace arithmetic held on past bulletins (scripts/backtest_bulletin.py). */
  check?: BulletinCheck | null;
  /** Preselected line, e.g. from the EB-3 Other Workers guide. */
  defaultCategory?: LineCategory;
  defaultCountry?: CountryKey;
  /** Hide the category select, for a page about one category. */
  lockCategory?: boolean;
  /**
   * Divide the line by the visas it actually got in the newest published year
   * and print years, labelled as that year's pace. On by default. It's arithmetic on one measured year, never a date: the page
   * says so beside the figure. Off, the supply is printed as a bare fact.
   */
  showYears?: boolean;
  /** `YYYY-MM-DD`: with it, the whole line is counted before a date is asked for. */
  today?: string;
  className?: string;
}

export function GreenCardLine({
  snapshot,
  pace,
  filingPace,
  paceMonth = null,
  check = null,
  defaultCategory = "EB2",
  defaultCountry = "india",
  lockCategory = false,
  showYears = true,
  today,
  className,
}: GreenCardLineProps) {
  const uid = useId();
  // On the place-in-line page the line and the date are asked once, at the top, and the URL is that page's to keep.
  const linked = usePlaceInLine();
  const [ownCategory, setCategory] = useState<LineCategory>(defaultCategory);
  const [ownCountry, setCountry] = useState<CountryKey>(defaultCountry);
  const [ownPriorityDate, setPriorityDate] = useState("");
  // Nothing is written to the URL until it has been read. Without this the
  // writer below ran in the same commit as the reader, with the INITIAL state,
  // and replaced a shared ?category=EW3 link with EB2/India; StrictMode's
  // second pass of the reader then read that back.
  const [ready, setReady] = useState(false);

  // Read ?category=&country=&pd= AFTER mount, so the page stays static: a
  // server read of searchParams would make it a render per visit.
  useEffect(() => {
    if (linked) return;
    const q = new URLSearchParams(window.location.search);
    const c = q.get("category");
    if (c && (LINE_CATEGORIES as readonly string[]).includes(c) && !lockCategory) setCategory(c as LineCategory);
    const k = q.get("country");
    if (k && (LINE_COUNTRIES as readonly string[]).includes(k)) setCountry(k as CountryKey);
    const pd = q.get("pd");
    if (pd && /^\d{4}-\d{2}-\d{2}$/.test(pd)) setPriorityDate(pd);
    setReady(true);
  }, [lockCategory, linked]);

  // Keep the URL shareable without a navigation.
  useEffect(() => {
    if (!ready || linked) return;
    const q = new URLSearchParams();
    if (!lockCategory) q.set("category", ownCategory);
    q.set("country", ownCountry);
    if (ownPriorityDate) q.set("pd", ownPriorityDate);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [ready, ownCategory, ownCountry, ownPriorityDate, lockCategory, linked]);

  // The shared selection can name a line this count doesn't cover (EB-1, EB-4, EB-5): it says so instead.
  const sharedLine = linked && (LINE_CATEGORIES as readonly string[]).includes(linked.category) ? (linked.category as LineCategory) : null;
  const category: LineCategory = linked ? (sharedLine ?? defaultCategory) : ownCategory;
  const country = linked ? linked.country : ownCountry;
  const priorityDate = linked ? linked.priorityDate : ownPriorityDate;
  const uncounted = linked !== null && sharedLine === null;

  // Before a date is asked for, the whole line: everyone in it stands ahead of somebody who joins today.
  const whole = !priorityDate && today !== undefined;
  const countedTo = priorityDate || (today ?? "");
  const result = useMemo(
    () => (countedTo && !uncounted ? estimateLine({ category, country, priorityDate: countedTo }, snapshot) : null),
    [category, country, countedTo, snapshot, uncounted],
  );

  const paceCell = pace[`${category}|${country}`] ?? null;
  const reach = paceCell && priorityDate ? monthsToReach(paceCell, priorityDate) : null;
  const filingCell = filingPace?.[`${category}|${country}`] ?? null;
  const when: WhenBoth | null =
    paceMonth && priorityDate && (filingCell || paceCell)
      ? {
          filing: filingCell ? whenCurrent(filingCell, priorityDate, paceMonth) : null,
          final: paceCell ? whenCurrent(paceCell, priorityDate, paceMonth) : null,
          from: paceMonth,
        }
      : null;
  const lineLabel = `${LINE_CATEGORY_LABEL[category]}, ${LINE_COUNTRY_LABEL[country]}`;

  return (
    <div className={cn("object", className)}>
      <div className="border-b-2 border-border p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <UsersThreeIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <h2 className={SECTION_TITLE}>Who&apos;s ahead of you?</h2>
        </div>{" "}
        <PlaceSelectionNote className="mt-3" />{" "}
        {linked ? null : (
        <div className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          {lockCategory ? null : (
            // Three lines, one tap each, across the top so their names fit.
            <ChoiceRow
              className="sm:col-span-2"
              label="Category"
              labelClassName="block text-sm font-bold"
              options={LINE_CATEGORIES.map((c) => ({ value: c, label: LINE_CATEGORY_LABEL[c] }))}
              value={category}
              onChange={setCategory}
            />
          )}{" "}
          <div>
            <Label htmlFor={`${uid}-country`} className="text-sm font-bold">
              Country of chargeability
            </Label>
            <select
              id={`${uid}-country`}
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryKey)}
              className={SELECT_CLASS}
            >
              {LINE_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {LINE_COUNTRY_LABEL[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor={`${uid}-pd`} className="text-sm font-bold">
              Priority date
            </Label>
            <DateInput
              id={`${uid}-pd`}
              value={priorityDate}
              onChange={(e) => setPriorityDate(e.target.value)}
              className="mt-2"
            />
          </div>
        </div>
        )}
      </div>

      {uncounted ? (
        <div className="p-6 sm:p-8">
          <p className="text-base leading-relaxed text-soft">
            <KeepWhole>
              {"This count covers EB-2, EB-3 and EB-3 Other Workers: the lines where USCIS publishes approved petitions " +
                "waiting, petitions pending and I-485s, by country. The cutoffs and the I-485s pending on this page " +
                "cover every line."}
            </KeepWhole>
          </p>
        </div>
      ) : !result ? (
        // BEFORE A DATE, THE ANSWER'S SHAPE: the count of people ahead, then
        // the line split into the three places they wait, hatched, with the
        // sentence that says what fills it in. Nothing in it is a figure.
        <div className="p-6 sm:p-8">
          <p className="text-sm font-bold text-muted-foreground">People ahead of you</p>{" "}
          <div aria-hidden="true" className="mt-2 h-12 w-56 max-w-full bg-sage" />{" "}
          <div
            aria-hidden="true"
            className="mt-5 flex h-8 border-dashed border-foreground/40 text-muted-foreground [&>*]:min-w-0 border"
          >
            <span className="w-1/4 border-r-2 border-dashed border-foreground/30 bg-hatch" />
            <span className="w-2/5 border-r-2 border-dashed border-foreground/30 bg-hatch-reverse" />
            <span className="flex-1 bg-hatch" />
          </div>{" "}
          <ul aria-hidden="true" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <li>Current, not finished</li>{" "}
            <li>Approved, waiting for the bulletin</li>{" "}
            <li><KeepWhole>{"Waiting for I-140 approval"}</KeepWhole></li>
          </ul>{" "}
          <MoreText gist="Your place shows once there is a date." className="mt-4">
            <p className="text-base text-muted-foreground">
              Pick a priority date and this fills in: how many people stand ahead of you in
              this line, where they sit, and how long the wait runs at the pace the line last moved.
            </p>
          </MoreText>
        </div>
      ) : result.kind === "no-data" ? (
        <div className="p-6 sm:p-8">
          <p className="text-base text-soft">{result.reason}</p>
        </div>
      ) : result.kind === "current" ? (
        // "current" here means nobody waits ahead of the date. In a month the chart prints U, no date is current.
        <div className={cn("p-6 sm:p-8", result.cutoff.kind === "unavailable" ? "bg-soft-bad" : "bg-sage")}>
          <p className={EYEBROW_CLASS}>{lineLabel}</p>{" "}
          <p className="mt-2 font-heading text-3xl font-bold leading-tight sm:text-4xl">
            {result.cutoff.kind === "unavailable" ? "No visa numbers in this line this month" : whole ? "Nobody waits for a visa number in this line" : "Your priority date is current"}
          </p>{" "}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
            {result.cutoff.kind === "current"
              ? `The ${formatMonth(result.bulletinMonth)} bulletin's final action chart reads C for this line: every priority date is current.`
              : result.cutoff.kind === "date"
                ? `The ${formatMonth(result.bulletinMonth)} bulletin's final action date for this line is ${formatAsOf(result.cutoff.iso)}, and yours is earlier.`
                : `Your date is earlier than this line's last published final action date. The ${formatMonth(result.bulletinMonth)} bulletin shows no numbers for it this month, so a green card waits until numbers return.`}{" "}
            What&apos;s left is USCIS or the consulate finishing the case.
          </p>
        </div>
      ) : (
        <LineAnswer
          result={result}
          lineLabel={lineLabel}
          category={category}
          reach={reach}
          when={linked ? null : when}
          priorityDate={priorityDate}
          whole={whole}
          showYears={showYears}
          check={check}
        />
      )}
    </div>
  );
}

type Estimate = Extract<ReturnType<typeof estimateLine>, { kind: "estimate" }>;

/** Each chart's month for the reader's date, and the bulletin month both count from. */
interface WhenBoth {
  filing: WhenCurrent | null;
  final: WhenCurrent | null;
  from: string;
}

function whenText(w: WhenCurrent): string {
  if (w.kind === "now") return "Now";
  if (w.kind === "shut") return "No numbers this month";
  if (w.kind === "stalled") return "Barely moving";
  return `About ${formatMonth(w.month) ?? w.month}`;
}

/**
 * The reader's own months: when the dates for filing chart should reach their date (the I-485 can be filed, in the
 * months USCIS takes that chart) and when the final action chart should (the green card can be approved), each at
 * that chart's own past pace. Second in the answer, under the count, because "when" is the question people bring.
 */
function WhenRows({ when }: { when: WhenBoth }) {
  const rows = (
    [
      { key: "filing", title: "You can file the I-485", chart: "Dates for filing chart", w: when.filing },
      { key: "final", title: "A green card can be approved", chart: "Final action chart", w: when.final },
    ] as const
  ).filter((r) => r.w !== null);
  return (
    <div className="border-b-2 border-border p-6 sm:p-8">
      <h3 className="font-heading text-lg font-bold">When your date should come current</h3>{" "}
      <dl className="mt-4 grid grid-cols-1 border-y-2 border-border sm:grid-cols-2 [&>*]:min-w-0">
        {rows.map((r, i) => (
          <div
            key={r.key}
            className={rows.length > 1 && i === 0 ? "border-b-2 border-border py-3 sm:border-b-0 sm:border-r-2 sm:pr-4" : "py-3 sm:pl-4"}
          >
            <dt className="text-sm text-soft">
              <span className="block font-bold text-foreground">{keepWhole(r.title)}</span>{" "}
              <span className="block">{r.chart}</span>
            </dt>{" "}
            <dd className="mt-1 font-heading text-2xl font-bold tabular-nums">{whenText(r.w!)}</dd>{" "}
          </div>
        ))}
      </dl>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        Each chart&apos;s own past pace, carried on from the {formatMonth(when.from)} bulletin. It&apos;s an estimate,
        never a promise: a cutoff can stand still or move back. USCIS says each month which chart it takes for{" "}
        <KeepWhole>{"I-485s"}</KeepWhole>, and for a case abroad the filing chart is when the National Visa Center asks
        for documents.
      </p>
    </div>
  );
}

function LineAnswer({
  result,
  lineLabel,
  category,
  reach,
  when,
  priorityDate,
  whole,
  showYears,
  check,
}: {
  result: Estimate;
  lineLabel: string;
  category: LineCategory;
  reach: ReturnType<typeof monthsToReach>;
  when: WhenBoth | null;
  priorityDate: string;
  /** No date yet: the count is the whole line, up to somebody who joins today. */
  whole: boolean;
  showYears: boolean;
  check: BulletinCheck | null;
}) {
  const tested = reach ? bulletinCheckSentence(check, reach.gapDays) : null;
  // The same wait three ways: how past readers this far behind actually fared against the pace.
  const marks = reach && reach.months > 0 ? waitMarks(check, reach.gapDays, reach.months) : null;
  const { parts } = result;
  const segs = [
    { key: "current", label: "Current, not finished", note: "I-485s USCIS holds with a visa number available", value: (parts.currentUnfinished.low + parts.currentUnfinished.high) / 2, cls: "bg-chart-green" },
    { key: "approved", label: "Approved, waiting for the bulletin", note: "USCIS's own count, spread across priority dates", value: (parts.approvedWaiting.low + parts.approvedWaiting.high) / 2, cls: "bg-chart-blue" },
    { key: "pending", label: "Waiting for I-140 approval", note: "pending petitions at the rate USCIS approves them", value: (parts.pendingApproval.low + parts.pendingApproval.high) / 2, cls: "bg-chart-yellow" },
  ];
  const total = segs.reduce((n, s) => n + s.value, 0);
  // The headline is the whole honest range (Oct 16 2026: it printed only the
  // high end). Where the estimate disagrees with USCIS's own I-485 count, the
  // low end is the estimate scaled down by that disagreement.
  const shown = plausibleRange(result);
  const perYear = result.supply?.perYear ?? 0;
  const final = when?.final;
  const sooner = showYears && perYear > 0 && final?.kind === "month" && shown.low / perYear > (final.months / 12) * 1.5 ? formatMonth(final.month) : null;

  return (
    <>
      <div className="border-b-2 border-border p-6 sm:p-8">
        <p className={EYEBROW_CLASS}>{lineLabel}</p>{" "}
        <p className="mt-2 font-heading text-4xl font-bold leading-[1.05] tabular-nums sm:text-5xl">
          {rangeText(shown.low, shown.high)}
        </p>{" "}
        <p className="mt-1 font-heading text-xl font-bold">{whole ? "people ahead of somebody who joins today" : "people ahead of you"}</p>{" "}
        {showYears && result.years && result.supply && perYear > 0 ? (
          <p className="mt-4 text-lg leading-relaxed">
            <b className="font-bold">{yearsText(shown.low / perYear, shown.high / perYear)} years</b>{" "}
            <span className="text-soft">
              at FY{result.supply.fy}&apos;s pace: {result.supply.perYear.toLocaleString("en-US")} green cards
              went to this line and country that year (State&apos;s Table V), families included.
            </span>
          </p>
        ) : result.supply ? (
          <p className="mt-4 text-lg leading-relaxed">
            <b className="font-bold tabular-nums">{result.supply.perYear.toLocaleString("en-US")}</b>{" "}
            <span className="text-soft">
              green cards went to this line and country in fiscal {result.supply.fy}, families included
              (State&apos;s Table V). The yearly number moves with spillover, so it isn&apos;t a promise.
            </span>
          </p>
        ) : null}{" "}
        {result.counted && result.counted.low > 0 ? (
          <p className="mt-2 text-base text-soft">
            USCIS counted at least{" "}
            <b className="font-bold text-foreground tabular-nums">{result.counted.low.toLocaleString("en-US")}</b><KeepWhole>{" of them in its I-485 inventory"}</KeepWhole>{result.i485AsOf ? ` of ${formatAsOf(result.i485AsOf)}` : ""}.
          </p>
        ) : null}

        {/* Two waits on one page have to say why they differ: the count over a year's green cards, and the cutoff's own pace. */}
        {sooner ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            {`The cutoff has moved faster than that. At its own pace it should reach your date about ${sooner}.`}
          </p>
        ) : null}{" "}
        {result.check?.disagrees && result.check.scaled ? (
          <>
            <p className="mt-2 max-w-3xl text-base leading-relaxed">
              <b className="font-bold">The high end is likely too high:</b> one person can hold several petitions.
            </p>{" "}
            <FinePrint summary="Why the range is this wide" className="mt-2">
              <p>
                The high end, {rangeText(result.peopleAhead.low, result.peopleAhead.high)}, counts every approved
                petition as one person and their family, and USCIS says one person can hold several petitions. At the
                dates-for-filing cutoff ({formatAsOf(result.check.at)}) that count puts{" "}
                {rangeText(result.check.estimate.low, result.check.estimate.high)} people ahead, where USCIS counted{" "}
                {roundPeople(result.check.counted.low)} who filed, {result.check.ratio.toFixed(1)} times as many. The low
                end, <b className="font-bold">{rangeText(result.check.scaled.low, result.check.scaled.high)}</b>, assumes
                it runs that far over everywhere. The real line is likely somewhere between.
              </p>
            </FinePrint>
          </>
        ) : null}
      </div>

      {when ? <WhenRows when={when} /> : null}

      <div className="border-b-2 border-border p-6 sm:p-8">
        <h3 className="font-heading text-lg font-bold">Who they are</h3>{" "}
        <ChartTips label="The three groups waiting" className="mt-4">
        <div className="flex h-8 w-full overflow-hidden border-input border" role="img" aria-label="The three groups waiting, to scale">
          {total > 0
            ? segs.map((s) => (
                <span
                  key={s.key}
                  className={cn("h-full", s.cls)}
                  style={{ width: `${(s.value / total) * 100}%` }}
                  aria-hidden="true"
                  data-tip={`${s.label}\n${roundPeople(s.value)} people\n${s.note}`}
                />
              ))
            : null}
        </div>
        </ChartTips>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-3">
          {segs.map((s) => (
            <Fragment key={s.key}>
              {" "}
              <li className="flex items-start gap-2">
                <span className={cn("mt-1.5 h-3 w-3 shrink-0 border-input border", s.cls)} aria-hidden="true" />{" "}
                <span>
                  <b className="block font-bold tabular-nums">{roundPeople(s.value)}</b>{" "}
                  <span className="block text-base font-semibold">{keepWhole(s.label)}</span>{" "}
                  <span className="block text-sm text-muted-foreground">{keepWhole(s.note)}</span>
                </span>
              </li>
            </Fragment>
          ))}
        </ul>
      </div>

      {whole ? null : <LineStrip histogram={result.histogram} front={result.front.iso} you={priorityDate} />}

      {reach ? (
        <div className="border-b-2 border-border p-6 sm:p-8">
          <h3 className="font-heading text-lg font-bold">The bulletin&apos;s own pace, for comparison</h3>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            Over the {reach.basis.spanMonths} months since October 2014, this line&apos;s final action date moved{" "}
            {Math.round(reach.basis.movedDays / DAYS_PER_MONTH_2DP)} months of priority dates
            {reach.basis.retrogressions > 0 ? `, with ${reach.basis.retrogressions} step${reach.basis.retrogressions === 1 ? "" : "s"} backwards` : ""}.
            At that pace it reaches your date in about{" "}
            <b className="font-bold">{formatYears(reach.months / 12)} years</b>. That&apos;s the past pace, and the
            line behind the cutoff grew fastest in the last three years, so the count above is the better guide.
          </p>{" "}
          {tested ? <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">{tested}</p> : null}{" "}
          {marks ? (
            <figure className="mt-5" data-testid="wait-marks">
              <figcaption className="text-sm font-bold">How the real wait ran for past readers this far behind</figcaption>{" "}
              <dl className="mt-2 grid grid-cols-1 border-y-2 border-border sm:grid-cols-3 [&>*]:min-w-0">
                {(
                  [
                    ["A quarter came current within", marks.fast],
                    ["Half within", marks.typical],
                    ["Three quarters within", marks.slow],
                  ] as const
                ).map(([label, months], i) => (
                  <div key={label} className={i < 2 ? "border-b-2 border-border py-3 sm:border-b-0 sm:border-r-2 sm:pr-4 sm:[&:not(:first-child)]:pl-4" : "py-3 sm:pl-4"}>
                    <dt className="text-sm text-soft">{label}</dt>{" "}
                    <dd className="font-heading text-xl font-bold tabular-nums">
                      {months === null ? "Longer than measured" : `${formatYears(months / 12)} years`}
                    </dd>{" "}
                  </div>
                ))}
              </dl>
            </figure>
          ) : null}
        </div>
      ) : null}

      <details className="group group/fold border-b-2 border-border p-6 sm:p-8">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
          <span>What this leaves out</span>{" "}
          <FoldCaret />
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
          <li>PERMs still at the Department of Labor with an earlier priority date. They join ahead of you once certified.</li>{" "}
          <li>Consular cases already current and waiting for an interview abroad.</li>{" "}
          <li>
            People who leave the line: who give up, switch category or get a green card another way. Nobody publishes
            how many, so nobody is taken out. That makes the count high.
          </li>{" "}
          <li>
            Duplicates. USCIS says one person can hold several approved petitions, and each counts. That makes the
            count high too.
          </li>{" "}
          <li>
            <KeepWhole>
              {"Priority dates kept from an earlier petition. Someone who files a new I-140 and keeps an older " +
                "date sits earlier in the line than their filing year, and this spread can't see it."}
            </KeepWhole>
          </li>
        </ul>
      </details>

      <details className="group group/fold p-6 sm:p-8">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
          <span>How this is worked out</span>{" "}
          <FoldCaret />
        </summary>
        <div className="mt-3 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
          <p>
            USCIS counted <b className="font-bold">{result.awaitingTotal.toLocaleString("en-US")}</b> approved
            petitions in this line waiting for a visa number as of {formatMonth(result.awaitingAsOf)}<KeepWhole>{", primary applicants only. It doesn't say which priority dates they hold, so this spreads them by how USCIS approved I-140s year by year, each moved back by the time the PERM took (a priority date is the day DOL received the PERM)."}</KeepWhole>
          </p>{" "}
          <p>
            <KeepWhole>
              {"That time is measured from DOL's decided cases for petitions filed since October 2023 (about 11 " +
                "to 17 months), plus up to six months to file the I-140, since a certification lasts 180 days. For " +
                "older petitions this site holds no DOL decisions, so it assumes "}
            </KeepWhole>{PERM_MONTHS_BEFORE_MEASURED.low} to{" "}
            {PERM_MONTHS_BEFORE_MEASURED.high} months. National interest waivers skip the PERM and keep their filing
            date. The range above carries both.
          </p>{" "}
          <p>
            Each petition becomes {FAMILY_SIZE[category].low.toFixed(2)} to {FAMILY_SIZE[category].high.toFixed(2)}{" "}
            <KeepWhole>
              {"people, the ratio DHS measured when this category got green cards in fiscal 2023 and 2024. " +
                "Pending I-140s are counted at the share USCIS approved in complete years. The I-485s already " +
                "current come straight from USCIS's monthly inventory, where cells of 1 to 10 are withheld, so " +
                "they're a range too."}
            </KeepWhole>
          </p>{" "}
          {result.check ? (
            <p>
              Checked where both views exist: at the dates-for-filing cutoff ({formatAsOf(result.check.at)}) the
              estimate is {rangeText(result.check.estimate.low, result.check.estimate.high)} and USCIS counted{" "}
              {roundPeople(result.check.counted.low)} who filed.{" "}
              {keepWhole(result.check.comparable
                ? "Most of this category adjusts inside the US, so the two should be close."
                : "Most of this category gets its visa abroad, which the I-485 inventory can't count, so a gap here is expected.")}
            </p>
          ) : null}
        </div>
      </details>
    </>
  );
}

/**
 * The line itself: people ahead by priority-date month, from the bulletin's
 * cutoff on the left to the reader's date on the right. Months are grouped
 * into quarters past four years so a bar never gets thinner than a pixel.
 */
function LineStrip({ histogram, front, you }: { histogram: Array<{ month: string; people: number }>; front: string; you: string }) {
  // Two calculators can share a page (EB-2 beside EB-3), so the id is per instance.
  const titleId = `${useId()}-strip`;
  const bars = useMemo(() => {
    if (histogram.length <= 48) return histogram.map((h) => ({ label: h.month, people: h.people }));
    const out: Array<{ label: string; people: number }> = [];
    for (let i = 0; i < histogram.length; i += 3) {
      const chunk = histogram.slice(i, i + 3);
      out.push({ label: chunk[0]!.month, people: chunk.reduce((n, c) => n + c.people, 0) });
    }
    return out;
  }, [histogram]);
  if (bars.length === 0) return null;
  const max = Math.max(...bars.map((b) => b.people), 1);
  const H = 150;
  const PAD = { l: 0, r: 0, t: 12, b: 2 };
  const first = bars[0]!.label;
  const last = bars[bars.length - 1]!.label;
  const draw = (W: number, id: string, box: string) => {
    const bw = (W - PAD.l - PAD.r) / bars.length;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={`w-full text-foreground ${box}`} role="img" aria-labelledby={id}>
          <title id={id}>{`People ahead by priority-date month, ${formatMonth(first)} to ${formatMonth(last)}`}</title>
          {bars.map((b, i) => {
            const h = ((H - PAD.t - PAD.b) * b.people) / max;
            return (
              <ChartHit
                key={b.label}
                tip={`${formatMonth(b.label)}${histogram.length > 48 ? " and the next two months" : ""}\nAbout ${roundPeople(b.people)} people`}
                x={PAD.l + i * bw}
                width={bw}
                y={PAD.t}
                height={H - PAD.t - PAD.b}
              >
                <rect
                  x={PAD.l + i * bw + 0.5}
                  y={H - PAD.b - h}
                  width={Math.max(bw - 1, 0.5)}
                  height={h}
                  // People in line ahead: the site's waiting yellow (round 3).
                  className="fill-chart-yellow"
                />
              </ChartHit>
            );
          })}
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-foreground" strokeWidth={2} />
        </svg>
    );
  };
  return (
    <div className="border-b-2 border-border p-6 sm:p-8">
      <h3 className="font-heading text-lg font-bold">Where they sit in the line</h3>{" "}
      <p className="mt-1 text-base text-muted-foreground">
        People ahead of you by priority date, from the bulletin&apos;s cutoff ({formatAsOf(front)}) to yours.
      </p>{" "}
      <ChartTips label="People ahead by priority-date month" className="@container mt-4">
        {draw(300, `${titleId}-phone`, "@[34rem]:hidden")}{" "}
        {draw(620, titleId, "hidden @[34rem]:block")}{" "}
        {/* Page text, so it keeps its size however small the drawing gets, and wraps where both don't fit. */}
        <p aria-hidden="true" className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
          <span>{formatMonth(first)}</span>{" "}
          <span className="ml-auto font-bold">You: {formatMonth(you.slice(0, 7))}</span>
        </p>
      </ChartTips>
    </div>
  );
}
