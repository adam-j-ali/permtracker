import { LiveTag } from "@/components/data/LiveTag";
import { DecidedBar } from "@/components/board/BoardParts";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { CatchingUp } from "@/components/pwd/CatchingUp";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { LcaDay, LcaToday } from "@/lib/lcaBoard";
import type { FlowSpan } from "@/lib/pwdNow";
import { checkedLabel, clockLabel } from "@/lib/time";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine, dayName, lastLabel } from "@/lib/todaySoFar";
import { longDate, monthDay } from "@convex/lib/months";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * The H-1B LCA board's today and its days (/lca-cases#today, #days): what DOL decided today (its morning batch) with
 * the time of the read and the last whole day beside it, what it did each day of the last four weeks, whether it's
 * keeping up with new filings, and how many were filed each day. Every figure is our check of DOL's case status, dated
 * by the morning DOL issued it (src/lib/lcaBoard.ts). Server component.
 */

/** How many days the day charts show: four weeks. */
const DAYS_SHOWN = 28;

const partsOf = (d: LcaDay) => [
  { status: "CERTIFIED", n: d.certified },
  { status: "DENIED", n: d.denied },
  { status: "WITHDRAWN", n: d.withdrawn },
];

export interface LcaTodayProps {
  reading: LcaToday | null;
  /** Every day of our check's record, oldest first (src/lib/lcaBoard.ts, lcaDays). */
  days: readonly LcaDay[];
  /** LCAs filed each day. */
  filedByDay: readonly (readonly [string, number])[];
  flow: { day: FlowSpan; week: FlowSpan } | null;
}

export function LcaTodaySection({ reading, days, filedByDay, flow }: LcaTodayProps) {
  const shown = days.slice(-DAYS_SHOWN);
  const asOf = reading?.asOf ?? null;
  // On a day DOL issues none, the last day it did stands alone.
  const closed = reading?.last ? closedLine(reading.day, reading.today?.total ?? 0, reading.now, isLcaWorkday) : null;
  const dayCols: Column[] = shown.map((d) => ({
    key: d.date,
    value: d.total,
    label: longDate(d.date) ?? d.date,
    tip: `${monthDay(d.date) ?? d.date}\n${formatInt(d.certified)} certified\n${formatInt(d.denied)} denied\n${formatInt(d.withdrawn)} withdrawn`,
    parts: [
      { value: d.certified, fill: "bg-chart-green border-data-good-ink" },
      { value: d.denied, fill: "bg-chart-red border-data-bad-ink" },
      { value: d.withdrawn, fill: "bg-chart-purple border-data-purple-ink" },
    ],
  }));
  // LCAs filed each day, the newest four weeks to the day before the newest read (a day still being filed isn't
  // whole): the line's in, beside the day chart's out.
  const before = reading?.day ?? null;
  const filedCols: Column[] = filedByDay
    .filter(([d]) => before === null || d < before)
    .slice(-DAYS_SHOWN)
    .map(([d, n]) => ({ key: d, value: n, label: longDate(d) ?? d, tip: `Filed ${monthDay(d) ?? d}\n${formatInt(n)} LCAs` }));
  const foot = `Our check of DOL's case status${asOf !== null ? `, read ${checkedLabel(asOf)}` : ""}.`;

  return (
    <>
      {reading && (reading.today || reading.last) ? (
        <section id="today" aria-labelledby="today-h" className="mt-12 scroll-mt-24">
          <h2 id="today-h" className={BAND_TITLE}>
            {closed ? "DOL's last working day" : "What DOL decided today"}
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            <KeepWhole>H-1B</KeepWhole> LCAs that left DOL&apos;s line, by our check of its case status. DOL issues its
            certifications in one batch early each working morning, so a day&apos;s count is whole once the morning&apos;s
            read is in.{closed ? ` ${closed}` : null}
          </p>{" "}
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
            {closed ? null : reading.today ? (
              <div>
                <p className="text-sm font-bold">
                  <LiveTag at={reading.asOf} className="mr-2" />
                  {`Today, ${dayName(reading.today.date)}${reading.asOf !== null ? `, read at ${clockLabel(reading.asOf)}` : ""}`}
                </p>{" "}
                <div className="mt-2">
                  <DecidedBar parts={partsOf(reading.today)} dayLabel={dayName(reading.today.date)} what="H-1B LCAs" />
                </div>
                {reading.today.total === 0 ? <p className="mt-2 text-base">None today.</p> : null}
              </div>
            ) : (
              <p className="text-base">Today&apos;s morning batch hasn&apos;t been read yet.</p>
            )}{" "}
            {reading.last ? (
              <div>
                <p className="text-sm font-bold">{lastLabel({ day: reading.last.date })}</p>{" "}
                <div className="mt-2">
                  <DecidedBar parts={partsOf(reading.last)} dayLabel={dayName(reading.last.date)} what="H-1B LCAs" />
                </div>
                {reading.last.total === 0 ? <p className="mt-2 text-base">None that day.</p> : null}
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
          {dayCols.length > 1 ? (
            <Tile
              id="lca-days"
              className="lg:col-span-7"
              claim="What DOL did each day"
              sub="LCAs that left the line each day: certified, denied, or withdrawn by the employer. DOL issues none on a weekend or a federal holiday."
              foot={`Dated by the morning DOL issued them. ${foot}`}
            >
              <ColumnChart
                columns={dayCols}
                label="H-1B LCAs that left DOL's line each day"
                first={monthDay(shown[0]!.date) ?? ""}
                last={monthDay(shown.at(-1)!.date) ?? ""}
                unit="LCAs"
              />
            </Tile>
          ) : null}{" "}

          {flow ? (
            <Tile
              id="lca-flow"
              className="lg:col-span-5"
              claim="Is DOL keeping up?"
              sub="LCAs that left DOL's line against new ones filed, today left out while it's still being filed."
              foot={foot}
            >
              <CatchingUp day={flow.day} week={flow.week} noun="LCAs" />
            </Tile>
          ) : null}{" "}

          {filedCols.length > 1 ? (
            <Tile
              id="lca-filed"
              className="lg:col-span-12"
              claim="LCAs filed each day"
              sub={keepWhole("New H-1B, H-1B1 and E-3 LCAs, by the day they were filed. Weekends and holidays run light.")}
              foot={foot}
            >
              <ColumnChart
                columns={filedCols}
                tone="yellow"
                label="H-1B LCAs filed each day"
                first={monthDay(filedCols[0]!.key) ?? ""}
                last={monthDay(filedCols.at(-1)!.key) ?? ""}
                unit="LCAs"
              />
            </Tile>
          ) : null}
        </div>
      </section>
    </>
  );
}
