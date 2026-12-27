import { ChartTips } from "@/components/data/ChartTips";
import { formatInt } from "@/lib/format";
import type { DayState, DayView, History } from "@convex/lib/uptime";
import { longDate } from "@convex/lib/months";

/**
 * A bar a day since checking began. Each state has its own mark and its own words, never a colour alone: solid for
 * every check answered, striped for some missed, a dashed outline for not checked. A phone shows the newest 30 days, and
 * under 30 the bars keep the width they have then, with their days named together.
 */
const MARK: Record<DayState, { bar: string; words: string }> = {
  answered: { bar: "border-t-2 border-data-good-ink bg-chart-green", words: "Every check answered" },
  missed: { bar: "border-2 border-foreground bg-chart-yellow bg-hatch text-foreground", words: "Some checks missed" },
  unchecked: { bar: "border-2 border-dashed border-input", words: "Not checked" },
};

const MONTH = 30;
const formatDay = (day: string): string => longDate(day) ?? day;

function tip(d: DayView): string {
  const counts = d.checks === 0 ? "No checks made" : `${formatInt(d.answered)} of ${formatInt(d.checks)} checks answered`;
  const longest = d.longestFailMinutes ? `\nLongest stretch missed: about ${formatInt(d.longestFailMinutes)} minutes` : "";
  return `${formatDay(d.day)}\n${MARK[d.state].words}\n${counts}${longest}`;
}

export function UptimeHistory({ history }: { history: History }) {
  const { days, since, checks, answered, percent } = history;
  const label = "Whether the site answered, by day";
  const missed = days.filter((d) => d.state === "missed").length;
  const last = days[days.length - 1]!.day;
  return (
    <div>
      <p className="text-base leading-relaxed text-soft">
        {`Checked from outside every 5 minutes since ${formatDay(since)}. ${formatInt(answered)} of ${formatInt(checks)} checks answered over ${formatInt(days.length)} ${days.length === 1 ? "day" : "days"}${percent === null ? "" : `, ${percent}%`}. A break shorter than 5 minutes can fall between two checks.`}
      </p>{" "}
      <ChartTips label={label} className="mt-4">
        <div className="flex h-16 items-stretch gap-[2px]" role="img" aria-label={`${label}: ${missed} of ${days.length} days had a missed check.`}>
          {days.map((d, i) => (
            <div key={d.day} data-tip={tip(d)} className={`min-w-0 max-w-7 flex-1 ${MARK[d.state].bar} ${i < days.length - MONTH ? "max-sm:hidden" : ""}`} />
          ))}
        </div>
      </ChartTips>{" "}
      {days.length < MONTH ? (
        <p className="mt-2 text-sm tabular-nums text-muted-foreground">{since === last ? formatDay(last) : `${formatDay(since)} to ${formatDay(last)}`}</p>
      ) : (
        <div className="mt-2 flex justify-between gap-4 text-sm tabular-nums text-muted-foreground">
          <span className="max-sm:hidden">{formatDay(since)}</span>{" "}
          <span className="sm:hidden">{formatDay(days[days.length - MONTH]!.day)}</span>{" "}
          <span>{formatDay(last)}</span>
        </div>
      )}{" "}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground" aria-label="Key">
        {(Object.keys(MARK) as DayState[]).map((state) => (
          <li key={state} className="flex items-center gap-2">
            <span aria-hidden="true" className={`inline-block size-4 shrink-0 ${MARK[state].bar}`} />{" "}
            {MARK[state].words}{" "}
          </li>
        ))}
      </ul>
      {/* sr-only on a <table> can't shrink it below its content; a div can. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Day{" "}</th>
              <th scope="col">Result{" "}</th>
              <th scope="col">Checks answered{" "}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td>{formatDay(d.day)}{" "}</td>
                <td>{MARK[d.state].words}{" "}</td>
                <td>{`${formatInt(d.answered)} of ${formatInt(d.checks)}`}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
