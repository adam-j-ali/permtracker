import { DecidedBar } from "@/components/board/BoardParts";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { CatchingUp } from "@/components/pwd/CatchingUp";
import { formatInt } from "@/lib/format";
import { catchingUp, type PwdQueueDoc } from "@/lib/pwdNow";
import { closedLine, dayName, lastLabel, soFarLabel } from "@/lib/todaySoFar";
import type { PwdDayTally, PwdTodaySoFar } from "@/lib/pwdToday";
import { longDate, monthDay } from "@convex/lib/months";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * The wage request board's today and its days (/pwd-cases#today, #days): what DOL decided today so far with the time
 * of the read and the last whole day beside it (src/lib/db/pwdToday.ts), whether DOL is keeping up with new requests,
 * what it did each day of the last four weeks, and how many requests were filed each day. Every figure is our check of
 * DOL's case status, PERM wage requests only. Server component.
 */

/** How many filing days the filings chart shows: the four weeks the day chart shows. */
const FILED_DAYS_SHOWN = 28;

// Another end is named only on a day that had one: most days have none.
const partsOf = (t: PwdDayTally) => [
  { status: "DETERMINATION ISSUED", n: t.counts.issued },
  { status: "WITHDRAWN", n: t.counts.withdrawn },
  ...(t.counts.other ? [{ status: "OTHER", n: t.counts.other }] : []),
];

export function PwdTodaySection({ reading, queue }: { reading: PwdTodaySoFar | null; queue: PwdQueueDoc | null }) {
  const flow = queue ? catchingUp(queue) : null;
  // On a day DOL is closed, its last working day stands alone.
  const closed = reading?.last ? closedLine(reading.day, reading.today?.counts.decided ?? 0, reading.now) : null;

  const dayCols: Column[] = (queue?.days ?? []).map((d) => {
    const split = d.issued !== undefined && d.withdrawn !== undefined;
    return {
      key: d.date,
      value: d.n,
      label: longDate(d.date) ?? d.date,
      tip: split
        ? `${monthDay(d.date)}\n${formatInt(d.issued ?? 0)} issued\n${formatInt(d.withdrawn ?? 0)} withdrawn${d.other ? `\n${formatInt(d.other)} other` : ""}${d.rfi ? `\n${formatInt(d.rfi)} RFIs asked` : ""}`
        : `${monthDay(d.date)}\n${formatInt(d.n)} left the line`,
      ...(split
        ? {
            parts: [
              { value: d.issued ?? 0, fill: "bg-chart-green border-data-good-ink" },
              { value: d.withdrawn ?? 0, fill: "bg-chart-purple border-data-purple-ink" },
              { value: d.other ?? 0, fill: "bg-chart-sage border-foreground" },
            ],
          }
        : {}),
    };
  });
  const rfis = (queue?.days ?? []).reduce((a, d) => a + (d.rfi ?? 0), 0);
  const hasRfis = (queue?.days ?? []).some((d) => d.rfi !== undefined);
  // Requests filed each day, the newest four weeks to the day before the chart's date (a day still being filed isn't
  // whole): the line's in, beside the day chart's out.
  const filedCols: Column[] = (queue?.filedByDay ?? [])
    .filter(([d]) => d < queue!.asOf)
    .slice(-FILED_DAYS_SHOWN)
    .map(([d, n]) => ({ key: d, value: n, label: longDate(d) ?? d, tip: `Filed ${monthDay(d) ?? d}\n${formatInt(n)} requests` }));

  return (
    <>
      {reading && (reading.today || reading.last) ? (
        <section id="today" aria-labelledby="today-h" className="mt-12 scroll-mt-24">
          <h2 id="today-h" className={BAND_TITLE}>
            {closed ? "DOL's last working day" : "What DOL decided today"}
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            PERM wage requests that left DOL&apos;s line, by our check of its case status: a wage set, a withdrawal or another
            end.{closed ? ` ${closed}` : null}
          </p>{" "}
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
            {closed ? null : reading.today ? (
              <div>
                <p className="text-sm font-bold">{soFarLabel(reading, reading.now)}</p>{" "}
                <div className="mt-2">
                  <DecidedBar parts={partsOf(reading.today)} dayLabel={dayName(reading.today.day)} what="PERM wage requests" />
                </div>
                {reading.today.counts.decided === 0 ? <p className="mt-2 text-base">None yet.</p> : null}
              </div>
            ) : (
              <p className="text-base">Today&apos;s first read hasn&apos;t run yet.</p>
            )}{" "}
            {reading.last ? (
              <div>
                <p className="text-sm font-bold">{lastLabel(reading.last)}</p>{" "}
                <div className="mt-2">
                  <DecidedBar parts={partsOf(reading.last)} dayLabel={dayName(reading.last.day)} what="PERM wage requests" />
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
          {dayCols.length > 1 ? (
            <Tile
              id="pwd-days"
              className="lg:col-span-7"
              claim="What DOL did each day"
              sub={`Requests that left the line each day, by what happened${hasRfis ? `; DOL also asked ${formatInt(rfis)} employers for more information` : ""}.`}
              foot={`Dated by the day DOL worked. Our check of DOL's case status, ${longDate(queue!.asOf)}.`}
            >
              <ColumnChart
                columns={dayCols}
                label="Wage requests that left DOL's line each day"
                first={monthDay(queue!.days[0]!.date) ?? ""}
                last={monthDay(queue!.days[queue!.days.length - 1]!.date) ?? ""}
                unit="requests"
              />
            </Tile>
          ) : null}{" "}

          {flow ? (
            <Tile
              id="pwd-flow"
              className="lg:col-span-5"
              claim="Is DOL keeping up?"
              sub="Requests that left DOL's line against new ones filed."
              foot={`Our check of DOL's case status, ${longDate(queue!.asOf)}.`}
            >
              <CatchingUp day={flow.day} week={flow.week} noun="requests" />
            </Tile>
          ) : null}{" "}

          {filedCols.length > 1 ? (
            <Tile
              id="pwd-filed"
              className="lg:col-span-12"
              claim="Requests filed each day"
              sub="New PERM wage requests, by the day they were filed. Weekends and holidays run light."
              foot={`Our check of DOL's case status, ${longDate(queue!.asOf)}.`}
            >
              <ColumnChart
                columns={filedCols}
                tone="yellow"
                label="PERM wage requests filed each day"
                first={monthDay(filedCols[0]!.key) ?? ""}
                last={monthDay(filedCols.at(-1)!.key) ?? ""}
                unit="requests"
              />
            </Tile>
          ) : null}
        </div>
      </section>
    </>
  );
}
