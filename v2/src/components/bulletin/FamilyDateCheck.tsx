"use client";

import { Fragment, useId } from "react";

import { usePickedLine } from "@/components/bulletin/PickedLine";
import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { COUNTRY_LABEL } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { familyReach, type FamilyLinePace } from "@/lib/familyReach";
import { upperFirst } from "@convex/lib/format";
import { estimatePriorityDate, type BulletinMonth, type ChartKind, type CountryKey } from "@/lib/perm";
import { filingVerdict, gapWords } from "@/lib/placeInLine";
import type { UscisChart } from "@/lib/uscisCharts";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

const COUNTRIES: readonly CountryKey[] = ["worldwide", "china", "india", "mexico", "philippines"];
const SELECT =
  `mt-2 block w-full ${FIELD_BOX}`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** One chart's answer for the date, as printed: earlier than the cutoff, on it, after it, or no visas this month. */
function against(newest: BulletinMonth, chart: ChartKind, category: string, country: CountryKey, priorityDate: string) {
  const e = estimatePriorityDate({ priorityDate, category, country, chart, bulletins: [newest] });
  if (!e.latest) return null;
  const cutoff = cutoffLabel(e.latest);
  if (e.latest.kind === "current") return { open: true, title: "Yes", line: "This line is current: every priority date in it is." };
  if (e.latest.kind === "unavailable") return { open: false, title: "Closed this month", line: "No visas are available in this line this month, whatever the date." };
  const days = e.daysFromCutoff ?? 0;
  if (days > 0) return { open: true, title: "Yes", line: `Your date is ${gapWords(days)} earlier than the cutoff, ${cutoff}.` };
  if (days === 0) return { open: false, title: "Not yet", line: `Your date is the cutoff day itself, ${cutoff}. A date has to be earlier.` };
  return { open: false, title: "Not yet", line: `Your date is ${gapWords(-days)} after the cutoff, ${cutoff}.` };
}

/**
 * A family priority date read against the newest bulletin's two charts: whether the case can be approved, and whether
 * an I-485 can be filed by the chart USCIS takes that month. For a date still behind the final action cutoff, when the
 * cutoff may reach it at its own past pace, shown only once that pace has been tested on past family bulletins.
 */
export function FamilyDateCheck({
  newest,
  categories,
  today,
  uscisMonth,
  uscisChart,
  pace = null,
  initialCategory,
  initialCountry = "worldwide",
  className,
}: {
  /** The newest bulletin's family charts. */
  newest: BulletinMonth;
  categories: readonly { code: string; label: string; who: string }[];
  /** Today, Eastern, from the server. */
  today: string;
  /** The month USCIS's own notice names and the chart it takes for family filings; null when it couldn't be read. */
  uscisMonth: string | null;
  uscisChart: UscisChart | null;
  /** The family charts' pace and its test (getFamilyLinePace); null shows no estimate. */
  pace?: FamilyLinePace | null;
  /** The line to open on, for a page about one line. */
  initialCategory?: string;
  initialCountry?: CountryKey;
  className?: string;
}) {
  const id = useId();
  const { category, country, priorityDate: date, setCategory, setCountry, setPriorityDate: setDate } = usePickedLine({
    category: initialCategory ?? categories[0]?.code ?? "F1",
    country: initialCountry,
  });

  const typed = DATE_RE.test(date);
  const future = typed && date > today;
  const month = formatMonth(newest.bulletinMonth);
  const approval = typed && !future ? against(newest, "finalAction", category, country, date) : null;
  const filing = typed && !future ? against(newest, "datesForFiling", category, country, date) : null;
  const uscis = typed && !future ? filingVerdict([newest], uscisMonth, uscisChart, category, country, date) : null;
  const ahead = typed && !future && pace?.check ? familyReach(pace, category, country, date, today) : null;
  // A date still behind the cutoff with no estimate says why, so an empty space isn't taken for a fault.
  const noReach =
    !approval || approval.open || ahead?.kind === "ahead"
      ? null
      : ahead?.kind === "shut"
        ? "We can't estimate when the cutoff reaches your date while the line is closed."
        : ahead?.kind === "stalled"
          ? "We can't estimate when the cutoff reaches your date, because this line hasn't moved forward enough since October 2014."
          : "We don't have an estimate of when the cutoff reaches your date right now.";
  const cards = [
    { key: "approval", ask: "Can the green card be approved?", chart: `Final action dates, ${month}`, answer: approval, after: null as string | null },
    {
      key: "filing",
      ask: "Is it past the dates for filing?",
      chart: `Dates for filing, ${month}`,
      answer: filing,
      after: uscis
        ? uscis.can
          ? `In the U.S., the date lets you file an I-485 in ${formatMonth(uscis.month)}: USCIS takes family filings on the ${uscis.chart} chart that month.`
          : `In the U.S., the date doesn't let you file an I-485 in ${formatMonth(uscis.month)}: USCIS takes family filings on the ${uscis.chart} chart that month.`
        : null,
    },
  ];

  return (
    <section aria-labelledby={`${id}-h`} className={cn("border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6", className)}>
      <h2 id={`${id}-h`} className={CARD_TITLE}>
        Check your priority date
      </h2>{" "}
      <p className="mt-1 text-base text-soft">
        <KeepWhole>{"It's the day USCIS received the I-130, printed on the receipt and approval notices."}</KeepWhole>
      </p>{" "}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div>
          <Label htmlFor={`${id}-date`} className="text-sm font-bold">
            Your priority date
          </Label>{" "}
          <DateInput id={`${id}-date`} value={date} onChange={(e) => setDate(e.target.value)} maxDate={today} className="mt-2" />
        </div>{" "}
        <div>
          <Label htmlFor={`${id}-cat`} className="text-sm font-bold">
            Category
          </Label>{" "}
          <select id={`${id}-cat`} value={category} onChange={(e) => setCategory(e.target.value)} className={SELECT}>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {`${c.label}: ${c.who}`}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <Label htmlFor={`${id}-country`} className="text-sm font-bold">
            Country of birth
          </Label>{" "}
          <select id={`${id}-country`} value={country} onChange={(e) => setCountry(e.target.value as CountryKey)} className={SELECT}>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {COUNTRY_LABEL[c]}
              </option>
            ))}
          </select>
        </div>
      </div>{" "}
      <div aria-live="polite">
        {future ? (
          <p className="mt-4 border-l-8 border-data-warn-ink bg-soft-wait p-4 text-base font-semibold">
            {`${formatAsOf(date)} hasn't come yet, so it can't be a priority date. Check the year.`}
          </p>
        ) : approval || filing ? (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            {cards.map((c) =>
              c.answer ? (
                <Fragment key={c.key}>
                  {" "}
                  <div className={cn("border-2 border-border p-4 sm:p-5", c.answer.open ? "bg-soft-good" : "bg-soft-wait")}>
                    <p className="text-sm font-bold text-muted-foreground">{c.ask}</p>{" "}
                    <p className="mt-1 font-heading text-2xl font-bold sm:text-3xl">{c.answer.title}</p>{" "}
                    <p className="mt-2 text-base">{c.answer.line}</p>{" "}
                    {c.after ? <p className="mt-2 text-base">{keepWhole(c.after)}</p> : null}{" "}
                    <p className="mt-2 text-sm text-muted-foreground">{c.chart}</p>
                  </div>
                </Fragment>
              ) : null,
            )}
          </div>
        ) : typed ? (
          <p className="mt-4 text-base">The newest bulletin prints no cutoff for this line.</p>
        ) : null}{" "}
        {ahead?.kind === "ahead" ? (
          <div className="mt-4 border-2 border-border bg-card p-4 sm:p-5">
            <p className="text-sm font-bold text-muted-foreground">When may the final action date reach it?</p>{" "}
            <p className="mt-1 font-heading text-2xl font-bold">{upperFirst(ahead.when)}</p>{" "}
            <p className="mt-2 text-base">
              {`That's the cutoff at its own past pace, from the family bulletins to ${formatMonth(pace!.month)}.`} {ahead.tested}
            </p>
          </div>
        ) : noReach ? (
          <p className="mt-4 text-base" data-no-estimate="">
            {noReach}
          </p>
        ) : null}
      </div>
    </section>
  );
}
