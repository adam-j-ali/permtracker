import type { ReactNode } from "react";
import { BarRows } from "@/components/data/BarRows";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { LinePicture } from "@/components/tools/LinePicture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ShareLine } from "@/components/updates/ShareLine";
import { FiledBars } from "@/components/uscis/FiledBars";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { ordinal } from "@/lib/bulletinRelease";
import { formatInt } from "@/lib/format";
import { COUNTED_CASES, FILED_BARS, monthOver, noticeDays, PACE_MIN_WORKDAYS, sameDaysSentence, turnSentence, turnShare, WHOSE_TURN_ID, type MonthPace, type OfficialMonth, type WhoseTurn } from "@/lib/uscisMonthPace";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";
import { longDate, monthDay, monthYear, shiftMonth, weekdayName } from "@convex/lib/months";

export const PACE_ID = "pace";

const H2 = "font-heading text-2xl font-bold sm:text-3xl";

/** The month's count, large, with what it means for the pace beside USCIS's own newest whole month. */
export function MonthAnswer({ pace, official, children }: { pace: MonthPace; official: OfficialMonth | null; children?: ReactNode }) {
  const facts: { figure: string; words: string }[] = [
    ...(pace.perWorkday ? [{ figure: formatInt(pace.perWorkday), words: "approved each working day" }] : []),
    ...(official
      ? [{ figure: formatInt(official.approved), words: `USCIS's own count for all of ${monthYear(official.month)}` }]
      : []),
    ...(pace.projected
      ? [{ figure: `About ${formatInt(pace.projected)}`, words: `where our count ends ${monthYear(pace.month)} at this pace. USCIS's own will be higher` }]
      : []),
  ];
  return (
    <section aria-labelledby="month-count" data-answer="" className="mt-8">
      <h2 id="month-count" className="sr-only">
        The month&apos;s count
      </h2>{" "}
      <div className="border-2 border-foreground bg-card p-5 shadow-[4px_4px_0_0_var(--foreground)] sm:p-6">
        <p className="font-mono text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">{formatInt(pace.approved)}</p>{" "}
        <p className="mt-2 text-lg font-semibold">
          <KeepWhole>{`${pace.form}s approved in ${monthYear(pace.month)}, through the ${ordinal(Number(pace.to.slice(8)))}`}</KeepWhole>
        </p>{" "}
        <p className="mt-1 text-base text-soft">{`${formatInt(pace.denied)} denied. USCIS's true total is higher: this counts ${COUNTED_CASES}.`}</p>{" "}
        {monthOver(pace) ? (
          <p className="mt-1 text-base text-soft">{`${monthYear(shiftMonth(pace.month, 1))} shows here once ${PACE_MIN_WORKDAYS} of that month's working days are counted.`}</p>
        ) : null}
      </div>{" "}
      {children}{" "}
      {facts.length > 0 ? (
        <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
          {facts.map((f) => (
            <div key={f.words} className="flex flex-col-reverse justify-end border-2 border-border bg-card p-4">
              <dt className="mt-1 text-base leading-snug text-soft">{f.words}</dt>{" "}
              <dd className="font-mono text-2xl font-bold tabular-nums">{f.figure}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function columns(pace: MonthPace): Column[] {
  return pace.days.map((d) => {
    const holiday = federalHolidayName(d.day);
    return {
      key: d.day,
      value: d.approved,
      label: longDate(d.day) ?? d.day,
      partial: d.settling,
      tip: [
        `${weekdayName(d.day)}, ${monthDay(d.day)}${holiday ? ` (${holiday})` : ""}`,
        `${formatInt(d.approved)} approved, ${formatInt(d.denied)} denied`,
        d.settling ? "Still being counted" : null,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });
}

/** This month beside the month before, over the same dates; day by day until the month before is held. */
export function MonthDays({ pace, official }: { pace: MonthPace; official: OfficialMonth | null }) {
  const same = pace.sameDays;
  const span = (month: string, through: number) => `${monthDay(`${month}-01`)} to ${through}`;
  return (
    <section id={PACE_ID} aria-labelledby="pace-title" className="mt-12 scroll-mt-24">
      <h2 id="pace-title" className={H2}>
        {monthOver(pace) ? `Was USCIS faster or slower in ${monthYear(pace.month)}?` : "Is USCIS faster or slower this month?"}
      </h2>{" "}
      {same ? (
        <>
          <p className="mt-2 text-lg font-semibold leading-relaxed">
            <KeepWhole>{sameDaysSentence(pace.form, same)}</KeepWhole>
          </p>{" "}
          <BarRows
            className="mt-4"
            label={`${pace.form}s approved each working day from the 1st to the ${ordinal(same.through)}, two months`}
            rows={[same.now, same.before].map((m, i) => ({
              key: m.month,
              label: span(m.month, same.through),
              sub: `${formatInt(m.approved)} approved over ${m.workdays} working days`,
              value: m.perWorkday,
              text: `${formatInt(m.perWorkday)} a day`,
              tone: i === 0 ? "green" : "blue",
            }))}
          />
        </>
      ) : null}{" "}
      {official ? (
        <p className="mt-3 text-base leading-relaxed">
          {`USCIS's own count for all of ${monthYear(official.month)} works out to ${formatInt(Math.round(official.approved / official.workdays))} each working day${pace.perWorkday && !same ? `, and we've counted ${formatInt(pace.perWorkday)} a working day in ${monthYear(pace.month)} among the cases we check` : ""}.`}
        </p>
      ) : null}{" "}
      {same ? null : (
        <ColumnChart
          columns={columns(pace)}
          tone="green"
          label={`${pace.form}s approved each day of ${monthYear(pace.month)}`}
          first={monthDay(pace.days[0]!.day) ?? ""}
          last={monthDay(pace.to) ?? ""}
          unit="approved"
          className="mt-4"
          partialKey="Still being counted"
        />
      )}{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        <KeepWhole>{["Each day is the date on USCIS's notice.", noticeDays(pace)].filter(Boolean).join(" ")}</KeepWhole>
      </p>
    </section>
  );
}

/** Which filing months the approvals came from: what someone waiting looks for, their own month. */
export function WhoseTurnNow({
  form,
  slug,
  month,
  turn,
  linked,
  pace,
  address,
  premium,
}: {
  form: string;
  slug: string;
  month: string;
  turn: WhoseTurn;
  linked: ReadonlySet<string>;
  /** The month's count, which the line to share opens on; without it there's nothing to share. */
  pace: MonthPace | null;
  /** The page's address as a chat shows it. */
  address: string;
  /** USCIS takes premium requests for some cases on this form. */
  premium: boolean;
}) {
  const share = pace ? turnShare(pace, turn, address, premium) : null;
  return (
    <section id={WHOSE_TURN_ID} aria-labelledby="turn-title" className="mt-12 scroll-mt-24">
      <h2 id="turn-title" className={H2}>
        <KeepWhole>{`Which ${form}s is USCIS approving now?`}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed">{`${turnSentence(turn)} Find the month you filed:`}</p>{" "}
      <SearchParamsBoundary>
        <FiledBars form={form} slug={slug} month={month} turn={{ months: turn.months, older: turn.older }} linked={[...linked]} />
      </SearchParamsBoundary>{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        {`From ${formatInt(turn.counted)} approved cases whose filing month we know. Every kind of ${form} is counted together, so a busy filing month has more approvals. The newest ${FILED_BARS} months are shown one by one, and everything older is the first column.`}
      </p>{" "}
      <KindsBreakNote form={form} className="mt-4" />{" "}
      {share && pace ? (
        <ShareLine
          quiet
          className="mt-6"
          event="approvals_line_shared"
          line={share.line}
          day={pace.to}
          picture={<LinePicture spec={share.picture} line={share.line} file={`${slug}-approvals-${month}`} event="approvals_line_shared" day={pace.to} />}
        />
      ) : null}
    </section>
  );
}
