import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip } from "@/components/data/FigureRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf, shortDayName } from "@/lib/dolFormat";
import { formatCompact, formatInt } from "@/lib/format";
import { weekChange, weekDirection, weekHolidays, weekPair, weekSentence, type TwoWeeksDoc } from "@/lib/uscisWeeks";
import { SECTION_TITLE } from "@/lib/pageTitle";

export const WEEK_AGAINST_LAST_ID = "this-week";

const words = (iso: string) => formatAsOf(iso) ?? iso;
// One formatter for the page: toLocaleDateString builds a new one on every call.
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const weekday = (iso: string) => WEEKDAY.format(new Date(`${iso}T12:00:00Z`));

export const weekQuestion = (form: string | null) => (form ? `Is USCIS approving more ${form}s this week?` : "Is USCIS approving more cases this week?");

/** A form's approval count for the week and its change, as one line for a page's questions; null when it's too few. */
export function weekAnswer(doc: TwoWeeksDoc | null, form: string | null): string | null {
  const pair = weekPair(doc, form);
  return doc && pair ? weekSentence(pair, words(doc.to)) : null;
}

const TONE = { up: "good", down: "bad", level: "neutral" } as const;

/** The week in one line for a first screen: the count, which way it moved, and the way to the days. */
export function WeekLine({
  doc,
  form,
  href = `#${WEEK_AGAINST_LAST_ID}`,
  more = "See it day by day",
}: {
  doc: TwoWeeksDoc | null;
  form: string | null;
  /** Where "day by day" is: on this page, or a form's decisions page. */
  href?: string;
  more?: string;
}) {
  const pair = weekPair(doc, form);
  if (!doc || !pair) return null;
  const dir = weekDirection(pair);
  return (
    <p className="mt-4 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 text-base">
      <span className="font-semibold">{`${formatInt(pair.approved.now)} approved in the 7 days to ${words(doc.to)}`}</span>{" "}
      <TrendChip trend={{ dir, tone: TONE[dir], text: weekChange(pair) }} />{" "}
      <a href={href} className="link inline-flex min-h-11 items-center">
        {more}
      </a>
    </p>
  );
}

/** Approvals each day of the newest seven beside the same weekday a week earlier, both weeks whole. */
export function WeekAgainstLast({ doc, form, className = "" }: { doc: TwoWeeksDoc | null; form: string | null; className?: string }) {
  const pair = weekPair(doc, form);
  if (!doc || !pair) return null;
  const what = form ? `${form}s` : "Cases";
  const max = Math.max(1, ...pair.days.flatMap((d) => [d.now, d.before]));
  const label = `${what} approved each day, this week and the week before`;
  const shut = weekHolidays(doc, shortDayName);
  // Seven columns on a phone have no room for five digits: the count is rounded there, and whole in the chart's tip and table.
  const wide = pair.days.some((d) => d.now >= 10_000);
  const bar = (n: number, tone: string) => <span className={`block flex-1 border ${tone}`} style={{ height: `${Math.max(1, (n / max) * 100)}%` }} />;
  return (
    <section id={WEEK_AGAINST_LAST_ID} aria-labelledby="week-title" className={`scroll-mt-24 ${className}`}>
      <h2 id="week-title" className={SECTION_TITLE}>
        <KeepWhole>{weekQuestion(form)}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{weekSentence(pair, words(doc.to))}</KeepWhole>
        {shut ? ` ${shut.includes(" and ") ? "Holidays fell" : "A holiday fell"} in these two weeks: ${shut}.` : ""}
      </p>{" "}
      <div aria-hidden="true" className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-data-good" /> {`${shortDayName(doc.from)} to ${shortDayName(doc.to)}`}
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-data-info-ink bg-soft-info" /> {`${shortDayName(pair.days[0]!.dayBefore)} to ${shortDayName(pair.days[pair.days.length - 1]!.dayBefore)}`}
        </span>
      </div>{" "}
      <ChartTips label={label} className="mt-4 max-w-2xl">
        <div className="flex h-48 items-end gap-2 sm:gap-4">
          {pair.days.map((d) => (
            <div
              key={d.day}
              data-tip={`${weekday(d.day)}, ${shortDayName(d.day)}: ${formatInt(d.now)} approved\n${weekday(d.dayBefore)}, ${shortDayName(d.dayBefore)}: ${formatInt(d.before)} approved`}
              className="flex h-full min-w-0 flex-1 items-end gap-px sm:gap-1"
            >
              {bar(d.before, "border-data-info-ink bg-soft-info")}
              {bar(d.now, "border-border bg-data-good")}
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-1.5 flex gap-2 sm:gap-4">
          {pair.days.map((d) => (
            <span key={d.day} className="min-w-0 flex-1 text-center text-sm text-muted-foreground">
              {weekday(d.day)}{" "}
              {wide ? <span className="block font-mono font-semibold tabular-nums tracking-tight text-foreground sm:hidden">{formatCompact(d.now)}{" "}</span> : null}
              <span className={`font-mono font-semibold tabular-nums tracking-tight text-foreground ${wide ? "hidden sm:block" : "block"}`}>{formatInt(d.now)}{" "}</span>
            </span>
          ))}
        </div>
      </ChartTips>{" "}
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        {`Denied: ${formatInt(pair.denied.now)}, against ${formatInt(pair.denied.before)} the week before. These are the cases our sample checks, by the day on USCIS's own notice. The newest days wait until we've looked at nearly every open case again, so both weeks are whole.`}
      </p>{" "}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Day{" "}</th>
              <th scope="col">Approved{" "}</th>
              <th scope="col">Approved a week earlier{" "}</th>
            </tr>
          </thead>
          <tbody>
            {pair.days.map((d) => (
              <Fragment key={d.day}>
                <tr>
                  <th scope="row">{`${weekday(d.day)}, ${shortDayName(d.day)}`}{" "}</th>
                  <td>{formatInt(d.now)}{" "}</td>
                  <td>{formatInt(d.before)}{" "}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
