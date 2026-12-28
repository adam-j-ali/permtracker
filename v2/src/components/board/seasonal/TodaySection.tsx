"use client";

// Drawn by the client from its figures (and still in the server's HTML): a server-drawn panel travelled twice, as
// HTML and as the page's data, and this page has four programs' worth.
import { LiveTag } from "@/components/data/LiveTag";
import { DecidedBar } from "@/components/board/BoardParts";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { CatchingUp } from "@/components/pwd/CatchingUp";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { FlowSpan } from "@/lib/pwdNow";
import { SEASONAL_FLOOR, type SeasonalDay, type SeasonalReading } from "@/lib/seasonalBoard";
import { checkedLabel, clockLabel, easternDay } from "@/lib/time";
import { dayName, lastLabel } from "@/lib/todaySoFar";
import { longDate, monthDay } from "@convex/lib/months";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * The seasonal and CNMI work board's newest day and its days (/seasonal-cases#today, #days), for the program picked:
 * what DOL decided on its newest working day, read the next morning, with the working day before it; what it did each
 * day of the last four weeks; whether it's keeping up with new filings; and how many were filed each day. Every figure
 * is our check of DOL's case status, each move dated by the day DOL worked it (src/lib/seasonalBoard.ts). A day's
 * split is drawn only from SEASONAL_FLOOR decisions or more; below it the counts are written out. Server component.
 */

/** How many days the day charts show: four weeks. */
const DAYS_SHOWN = 28;

const partsOf = (d: SeasonalDay) => [
  { status: "CERTIFIED", n: d.certified },
  { status: "WAGE SET", n: d.wage },
  { status: "DENIED", n: d.denied },
  { status: "WITHDRAWN", n: d.withdrawn },
  { status: "OTHER", n: d.other },
];

/** "12 decided: 8 certified, 2 denied and 2 withdrawn": a day too small to draw as shares. */
function countsLine(d: SeasonalDay): string {
  const words = [
    d.certified ? `${formatInt(d.certified)} certified` : null,
    d.wage ? `${formatInt(d.wage)} with a wage set` : null,
    d.denied ? `${formatInt(d.denied)} denied` : null,
    d.withdrawn ? `${formatInt(d.withdrawn)} withdrawn` : null,
    d.other ? `${formatInt(d.other)} returned or ended another way` : null,
  ].filter((w): w is string => !!w);
  if (!words.length) return "None decided.";
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]!;
  return `${formatInt(d.total)} decided: ${list}.`;
}

function DayFigure({ day, what }: { day: SeasonalDay; what: string }) {
  if (day.total >= SEASONAL_FLOOR) return <DecidedBar parts={partsOf(day)} dayLabel={dayName(day.date)} what={what} />;
  return <p className="text-base">{countsLine(day)}</p>;
}

export interface SeasonalTodayProps {
  reading: SeasonalReading | null;
  /** Every day of our check's record, oldest first (seasonalDays). */
  days: readonly SeasonalDay[];
  /** Filings each day, the forms the days count. */
  filedByDay: readonly (readonly [string, number])[];
  flow: { day: FlowSpan; week: FlowSpan } | null;
  /** "H-2B filings". */
  nouns: string;
  /** Said in place of the days when the program's own record runs short (H-2A, src/lib/seasonalBoard.ts). */
  withheld?: string | null;
  /** What the filings each day count: "applications and wage requests", or "applications" for H-2A. */
  filedWords?: string;
}

export function SeasonalTodaySection({
  reading,
  days,
  filedByDay,
  flow,
  nouns,
  withheld = null,
  filedWords = "applications and wage requests",
}: SeasonalTodayProps) {
  const newest = reading?.last?.date ?? days.at(-1)?.date ?? null;
  const shown = days.filter((d) => newest === null || d.date <= newest).slice(-DAYS_SHOWN);
  const asOf = reading?.asOf ?? null;
  const shownTotal = shown.reduce((n, d) => n + d.total, 0);
  const dayCols: Column[] = shown.map((d) => ({
    key: d.date,
    value: d.total,
    label: longDate(d.date) ?? d.date,
    tip: `${monthDay(d.date) ?? d.date}\n${formatInt(d.certified)} certified\n${formatInt(d.wage)} wage requests decided\n${formatInt(d.denied)} denied\n${formatInt(d.withdrawn)} withdrawn${d.other ? `\n${formatInt(d.other)} returned or ended another way` : ""}`,
    parts: [
      { value: d.certified, fill: "bg-data-good-ink border-data-good-ink", label: "Certified" },
      { value: d.wage, fill: "bg-chart-green border-data-good-ink", label: "Wage set" },
      { value: d.denied, fill: "bg-chart-red border-data-bad-ink", label: "Denied" },
      { value: d.withdrawn, fill: "bg-chart-purple border-data-purple-ink", label: "Withdrawn" },
      { value: d.other, fill: "bg-chart-sage border-foreground", label: "Ended another way" },
    ],
  }));
  // Filings each day, the newest four weeks to the newest day read: the line's in, beside the day chart's out.
  const filedCols: Column[] = filedByDay
    .filter(([d]) => newest === null || d <= newest)
    .slice(-DAYS_SHOWN)
    .map(([d, n]) => ({ key: d, value: n, label: longDate(d) ?? d, tip: `Filed ${monthDay(d) ?? d}\n${formatInt(n)} ${nouns}` }));
  const filedTotal = filedCols.reduce((n, c) => n + c.value, 0);
  const foot = `Our check of DOL's case status${asOf !== null ? `, read ${checkedLabel(asOf)}` : ""}.`;
  const readAt =
    reading && reading.asOf !== null
      ? `, read at ${clockLabel(reading.asOf)}${easternDay(reading.asOf) === reading.day ? " today" : ""}`
      : "";

  return (
    <>
      {reading && (reading.last || reading.before) ? (
        <section id="today" aria-labelledby="today-h" className="mt-12 scroll-mt-24">
          <h2 id="today-h" className={BAND_TITLE}>
            What DOL decided on its last working day
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            {keepWhole(
              `${nouns} that left DOL's line, by our check of its case status. DOL decides them through its working day, so a day's count is whole the next morning.`,
            )}
          </p>{" "}
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
            {reading.last ? (
              <div>
                <p className="text-sm font-bold">
                  <LiveTag at={reading.asOf} className="mr-2" />
                  {`${lastLabel({ day: reading.last.date })}${readAt}`}
                </p>{" "}
                <div className="mt-2">
                  <DayFigure day={reading.last} what={nouns} />
                </div>
              </div>
            ) : (
              <p className="text-base">This morning&apos;s read hasn&apos;t run yet.</p>
            )}{" "}
            {reading.before ? (
              <div>
                <p className="text-sm font-bold">{lastLabel({ day: reading.before.date })}</p>{" "}
                <div className="mt-2">
                  <DayFigure day={reading.before} what={nouns} />
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}{" "}

      <section id="days" aria-labelledby="days-h" className="mt-12 scroll-mt-24">
        <h2 id="days-h" className={BAND_TITLE}>
          Each day
        </h2>{" "}
        <div className="mt-5 grid grid-cols-1 gap-2 lg:grid-cols-12 [&>*]:min-w-0">
          {withheld ? (
            <p className="max-w-3xl border-l-4 border-data-warn pl-4 text-base leading-relaxed lg:col-span-12">{keepWhole(withheld)}</p>
          ) : dayCols.length > 1 && shownTotal >= SEASONAL_FLOOR ? (
            <Tile
              id="seasonal-days"
              className="lg:col-span-7"
              claim="What DOL did each day"
              sub="Filings that left the line each day: applications certified, wage requests given a wage, denied, or withdrawn by the employer. DOL decides none on a weekend or a federal holiday."
              foot={`Dated by the day DOL decided them. ${foot}`}
            >
              <ColumnChart
                columns={dayCols}
                label={`${nouns} that left DOL's line each day`}
                first={monthDay(shown[0]!.date) ?? ""}
                last={monthDay(shown.at(-1)!.date) ?? ""}
                unit="filings"
              />
            </Tile>
          ) : (
            <p className="text-base lg:col-span-7">
              {`${formatInt(shownTotal)} ${nouns} left DOL's line in the last four weeks of our check, too few to draw.`}
            </p>
          )}{" "}

          {!withheld && flow && flow.week.out + flow.week.filed >= SEASONAL_FLOOR ? (
            <Tile
              id="seasonal-flow"
              className="lg:col-span-5"
              claim="Is DOL keeping up?"
              sub={keepWhole(`${nouns} that left DOL's line against new ones filed, through the newest day our check has read.`)}
              foot={foot}
            >
              <CatchingUp day={flow.day} week={flow.week} noun={nouns} />
            </Tile>
          ) : null}{" "}

          {!withheld && filedCols.length > 1 && filedTotal >= SEASONAL_FLOOR ? (
            <Tile
              id="seasonal-filed"
              className="lg:col-span-12"
              claim={keepWhole(`${nouns} filed each day`)}
              sub={`New ${filedWords}, by the day they were filed. Job orders aren't counted here. Weekends and holidays run light.`}
              foot={foot}
            >
              <ColumnChart
                columns={filedCols}
                tone="yellow"
                label={`${nouns} filed each day`}
                first={monthDay(filedCols[0]!.key) ?? ""}
                last={monthDay(filedCols.at(-1)!.key) ?? ""}
                unit="filings"
              />
            </Tile>
          ) : null}
        </div>
      </section>
    </>
  );
}
