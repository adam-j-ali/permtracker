import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { formatAsOf } from "@/lib/dolFormat";
import { weekdayBars, weekdaySentence, type WeekdaysDoc } from "@/lib/uscisWeekdays";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** Which days of the week USCIS decides on, as the sample saw it: one bar a weekday, approvals under denials. */
export function WeekdayDecisions({ doc, form }: { doc: WeekdaysDoc | null; form: string | null }) {
  const own = weekdayBars(doc, form);
  const bars = own ?? weekdayBars(doc, null);
  if (!doc || !bars) return null;
  const what = own && form ? `${form} decisions` : "Decisions";
  const max = Math.max(1, ...bars.map((b) => b.average));
  const weeks = Math.max(...doc.days);
  const label = `${what} on an average day, by weekday`;
  return (
    <section aria-labelledby="weekday-title" className="mt-12">
      <h2 id="weekday-title" className={SECTION_TITLE}>
        <KeepWhole>{`${what} by day of the week`}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">{weekdaySentence(bars)}</p>{" "}
      <div aria-hidden="true" className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-data-good" /> Approved
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-data-bad" /> Denied
        </span>
      </div>{" "}
      <ChartTips label={label} className="mt-4 max-w-2xl">
        <div className="flex h-56 items-end gap-2 sm:gap-4">
          {bars.map((b) => {
            const all = b.approved + b.denied;
            return (
              <div key={b.name} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                <span aria-hidden="true" className="whitespace-nowrap pb-1 text-center text-sm tabular-nums tracking-tight">{formatInt(b.average)}{" "}</span>
                <div
                  data-tip={`${b.name}\nAbout ${formatInt(b.average)} decisions on an average one\n${formatInt(b.approved)} approved and ${formatInt(b.denied)} denied over ${b.days} ${b.days === 1 ? "day" : "days"}`}
                  className="flex shrink-0 flex-col border border-border"
                  style={{ height: `${Math.max(1, (b.average / max) * 85)}%` }}
                >
                  {b.denied > 0 ? <div className="border-b border-border bg-data-bad" style={{ height: `${(b.denied / all) * 100}%` }} /> : null}
                  <div className="flex-1 bg-data-good" />
                </div>
              </div>
            );
          })}
        </div>
        <div aria-hidden="true" className="mt-1.5 flex gap-2 sm:gap-4">
          {bars.map((b) => (
            <span key={b.name} className="min-w-0 flex-1 text-center text-sm text-muted-foreground">{b.name.slice(0, 3)}{" "}</span>
          ))}
        </div>
      </ChartTips>{" "}
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        {`Cases our sample saw approved or denied, by the day on USCIS's own notice, ${formatAsOf(doc.from)} to ${formatAsOf(doc.to)}: ${weeks} ${weeks === 1 ? "week" : "weeks"}${doc.holidays.length > 0 ? ", federal holidays left out" : ""}. This isn't every USCIS decision.`}
      </p>{" "}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Weekday{" "}</th>
              <th scope="col">Average{" "}</th>
              <th scope="col">Approved{" "}</th>
              <th scope="col">Denied{" "}</th>
              <th scope="col">Days counted{" "}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <Fragment key={b.name}>
                <tr>
                  <th scope="row">{b.name}{" "}</th>
                  <td>{formatInt(b.average)}{" "}</td>
                  <td>{formatInt(b.approved)}{" "}</td>
                  <td>{formatInt(b.denied)}{" "}</td>
                  <td>{b.days}{" "}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
