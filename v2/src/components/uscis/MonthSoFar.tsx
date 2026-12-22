import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { LinePicture } from "@/components/tools/LinePicture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ShareLine } from "@/components/updates/ShareLine";
import { ordinal } from "@/lib/bulletinRelease";
import { formatInt } from "@/lib/format";
import { FILED_BARS, turnSentence, turnShare, WHOSE_TURN_ID, type MonthPace, type OfficialMonth, type WhoseTurn } from "@/lib/uscisMonthPace";
import { formMonthPath } from "@/lib/uscisMonthShare";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";
import { longDate, monthDay, monthYear, weekdayName } from "@convex/lib/months";

export const PACE_ID = "pace";

const H2 = "font-heading text-2xl font-bold sm:text-3xl";

/** The month's count, large, with what it means for the pace beside USCIS's own newest whole month. */
export function MonthAnswer({ pace, official }: { pace: MonthPace; official: OfficialMonth | null }) {
  const facts: { figure: string; words: string }[] = [
    ...(pace.perWorkday ? [{ figure: formatInt(pace.perWorkday), words: "approved each working day so far" }] : []),
    ...(official
      ? [{ figure: formatInt(official.approved), words: `USCIS's own count for all of ${monthYear(official.month)}` }]
      : []),
    ...(pace.projected
      ? [{ figure: `About ${formatInt(pace.projected)}`, words: `our estimate for all of ${monthYear(pace.month)}, if this pace holds` }]
      : []),
  ];
  return (
    <section aria-labelledby="month-count" data-answer="" className="mt-8">
      <h2 id="month-count" className="sr-only">
        The month so far
      </h2>{" "}
      <div className="max-w-3xl border-2 border-foreground bg-card p-5 shadow-[4px_4px_0_0_var(--foreground)] sm:p-6">
        <p className="font-mono text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">{formatInt(pace.approved)}</p>{" "}
        <p className="mt-2 text-lg font-semibold">
          <KeepWhole>{`${pace.form}s approved in ${monthYear(pace.month)}, through the ${ordinal(Number(pace.to.slice(8)))}`}</KeepWhole>
        </p>{" "}
        <p className="mt-1 text-base text-soft">{`${formatInt(pace.denied)} denied. USCIS's true total is higher: this counts the online cases we check one by one.`}</p>
      </div>{" "}
      {facts.length > 0 ? (
        <dl className="mt-5 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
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

/** Every day of the month, and the working days that explain why two months aren't alike. */
export function MonthDays({ pace, official }: { pace: MonthPace; official: OfficialMonth | null }) {
  return (
    <section id={PACE_ID} aria-labelledby="pace-title" className="mt-12 max-w-3xl scroll-mt-24">
      <h2 id="pace-title" className={H2}>
        Is USCIS faster or slower this month?
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        {official
          ? `Compare working days, not dates: ${monthYear(pace.month)} has ${pace.workdays}, and ${monthYear(official.month)} had ${official.workdays}. USCIS's own count works out to ${formatInt(Math.round(official.approved / official.workdays))} each working day that month${pace.perWorkday ? `, and we've counted ${formatInt(pace.perWorkday)} this month without the paper cases` : ""}.`
          : `${monthYear(pace.month)} has ${pace.workdays} working days.`}
      </p>{" "}
      <ColumnChart
        columns={columns(pace)}
        tone="green"
        label={`${pace.form}s approved each day of ${monthYear(pace.month)}`}
        first={monthDay(pace.days[0]!.day) ?? ""}
        last={monthDay(pace.to) ?? ""}
        unit="approved"
        className="mt-4"
        partialKey="Still being counted"
      />{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        Each day is the date on USCIS&apos;s notice. Many notices carry a Saturday&apos;s date and few a Monday&apos;s, so the notice seems to be dated a day after the work.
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
  const rows: BarRow[] = turn.months.map((m) => ({
    key: m.month,
    label: linked.has(m.month) ? (
      <Link href={formMonthPath(slug, m.month)} className="link">
        {`Filed ${monthYear(m.month)}`}
      </Link>
    ) : (
      `Filed ${monthYear(m.month)}`
    ),
    value: m.approved,
    text: m.share,
    tone: "green",
    tip: `Filed ${monthYear(m.month)}\n${formatInt(m.approved)} approved in ${monthYear(month)}, ${m.share} of them`,
  }));
  if (turn.older) {
    rows.push({
      key: "older",
      label: `Filed before ${monthYear(turn.older.before)}`,
      value: turn.older.approved,
      text: turn.older.share,
      tone: "blue",
      tip: `Filed before ${monthYear(turn.older.before)}\n${formatInt(turn.older.approved)} approved in ${monthYear(month)}, ${turn.older.share} of them`,
    });
  }
  return (
    <section id={WHOSE_TURN_ID} aria-labelledby="turn-title" className="mt-12 max-w-3xl scroll-mt-24">
      <h2 id="turn-title" className={H2}>
        <KeepWhole>{`Which ${form}s is USCIS approving now?`}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed">{`${turnSentence(turn)} Find the month you filed:`}</p>{" "}
      <BarRows inline rows={rows} label={`${form}s approved in ${monthYear(month)}, by the month they were filed`} className="mt-5" />{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        {`Share of the ${formatInt(turn.counted)} approved cases whose filing month we know. Every kind of ${form} is counted together, so a busy filing month has more approvals. The newest ${FILED_BARS} months are shown one by one.`}
      </p>{" "}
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
