import { TrendChip } from "@/components/data/FigureRow";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import type { BlockApprovalDay } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { blockWeek, LEVEL_PCT, weekChange, weekHolidays, type TwoWeeksDoc } from "@/lib/uscisWeeks";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { monthDay, weekdayName } from "@convex/lib/months";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";
import { SECTION_TITLE } from "@/lib/pageTitle";

const words = (iso: string) => formatAsOf(iso) ?? iso;

/** Each day from the oldest held to the newest, a day with none as a zero; the days still filling are hatched. */
function columns(days: readonly BlockApprovalDay[], settled: string | null): Column[] {
  const got = new Map(days.map((d) => [d.day, d]));
  const out: Column[] = [];
  for (let day = days.at(-1)!.day; day <= days[0]!.day; day = addDaysToISO(day, 1)) {
    const held = got.get(day);
    const holiday = federalHolidayName(day);
    const partial = settled !== null && day > settled;
    out.push({
      key: day,
      value: held?.n ?? 0,
      label: words(day),
      partial,
      tip: [
        `${weekdayName(day)}, ${monthDay(day)}${holiday ? ` (${holiday})` : ""}`,
        `${formatInt(held?.n ?? 0)} approved`,
        ...(held?.forms.slice(0, 4).map((f) => `${formatInt(f.n)} ${f.form ?? "other"}`) ?? []),
        ...(partial ? ["Still being counted"] : []),
      ].join("\n"),
    });
  }
  return out;
}

/** One block's approvals by day, and its last finished week against the one before with the reason a week can run short. */
export function BlockApprovalDays({ block, days, weeks }: { block: string; days: readonly BlockApprovalDay[]; weeks: TwoWeeksDoc | null }) {
  if (days.length === 0) return null;
  const week = blockWeek(days, weeks);
  const shut = weeks && week ? weekHolidays(weeks, words) : null;
  const { now, before } = week?.approved ?? { now: 0, before: 0 };
  const level = Math.abs(now - before) * 100 < LEVEL_PCT * before;
  return (
    <section id="approvals-by-day" className="mt-10 max-w-3xl scroll-mt-24" aria-labelledby="approval-days-title">
      <h2 id="approval-days-title" className={SECTION_TITLE}>
        Approvals by day in {block}
      </h2>{" "}
      {weeks && week ? (
        <>
          <p className="mt-3 font-mono text-4xl font-bold leading-none tabular-nums">
            {formatInt(now)}
            <span className="font-sans text-lg font-bold tracking-normal"> approved</span>
          </p>{" "}
          <p className="mt-2 text-base">{`In the 7 days to ${words(weeks.to)}, the newest we've finished checking.`}</p>{" "}
          <TrendChip
            className="mt-2"
            trend={
              level
                ? { text: weekChange(week).replace(/^a/, "A"), dir: "level", tone: "neutral" }
                : { text: weekChange(week), dir: now > before ? "up" : "down", tone: now > before ? "good" : "bad" }
            }
          />{" "}
          {shut ? <p className="mt-2 text-base">{`${shut.includes(" and ") ? "Holidays fell" : "A holiday fell"} in these two weeks: ${shut}.`}</p> : null}{" "}
        </>
      ) : null}
      <ColumnChart
        columns={columns(days, weeks?.to ?? null)}
        tone="green"
        label={`Approvals in ${block}, by day`}
        first={monthDay(days.at(-1)!.day) ?? ""}
        last={monthDay(days[0]!.day) ?? ""}
        unit="approved"
        className="mt-4"
        partialKey="Still being counted"
      />{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`The day on USCIS's notice, or the day we saw the approval when the notice has none. The newest days grow as we check more cases, so a small number today isn't a slow day yet.${week && !week.every ? " The two weeks compare only cases we were already checking when they began." : ""}`}
      </p>
    </section>
  );
}
