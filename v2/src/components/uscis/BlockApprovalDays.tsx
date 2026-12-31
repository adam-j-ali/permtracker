"use client";

import { TrendChip } from "@/components/data/FigureRow";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { useBlockForm } from "@/components/uscis/useBlockForm";
import { ALL_FORMS, formDays, type ApprovalDays } from "@/lib/blockDays";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { LEVEL_PCT, weekChange, type BlockWeek } from "@/lib/uscisWeeks";
import { monthDay, weekdayName } from "@convex/lib/months";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";

const words = (iso: string) => formatAsOf(iso) ?? iso;

/** The most forms a day's tooltip names under its total. */
const TIP_FORMS = 4;

/** One form's days (or every form's), a day with none as a zero; the days still filling are hatched. */
function columns(days: ApprovalDays, form: string, settled: string | null): Column[] {
  const others = Object.keys(days.byForm).filter((f) => f !== ALL_FORMS);
  return formDays(days, form).map(([day, n], i) => {
    const holiday = federalHolidayName(day);
    const partial = settled !== null && day > settled;
    const byForm = form === ALL_FORMS ? others.map((f) => [f, days.byForm[f]![i]!] as const).filter(([, k]) => k > 0) : [];
    return {
      key: day,
      value: n,
      label: words(day),
      partial,
      tip: [
        `${weekdayName(day)}, ${monthDay(day)}${holiday ? ` (${holiday})` : ""}`,
        `${formatInt(n)} approved`,
        ...byForm.sort(([, a], [, b]) => b - a).slice(0, TIP_FORMS).map(([f, k]) => `${formatInt(k)} ${f}`),
        ...(partial ? ["Still being counted"] : []),
      ].join("\n"),
    };
  });
}

/**
 * One block's approvals by day for the form picked on its card, and that form's last finished week against the one
 * before, with the reason a week can run short.
 */
export function BlockApprovalDays({
  block,
  days,
  weeks,
  weekTo,
  shut,
}: {
  block: string;
  days: ApprovalDays | null;
  /** Each form's last two finished weeks (blockWeek), by its key; a form with too few approvals has none. */
  weeks: Readonly<Record<string, BlockWeek>>;
  /** The last day of the newest finished week. */
  weekTo: string | null;
  /** The holidays in those two weeks, in words. */
  shut: string | null;
}) {
  const picked = useBlockForm();
  if (!days || !days.byForm[ALL_FORMS]?.some((n) => n > 0)) return null;
  const form = days.byForm[picked] ? picked : ALL_FORMS;
  const named = form === ALL_FORMS ? "Approvals" : `${form} approvals`;
  const week = weekTo ? weeks[form] : undefined;
  const { now, before } = week?.approved ?? { now: 0, before: 0 };
  const level = Math.abs(now - before) * 100 < LEVEL_PCT * before;
  return (
    <section id="approvals-by-day" className="mt-10 max-w-3xl scroll-mt-24" aria-labelledby="approval-days-title">
      <h2 id="approval-days-title" className={SECTION_TITLE}>
        {`${named} by day in ${block}`}
      </h2>{" "}
      {weekTo && week ? (
        <>
          <p className="mt-3 font-mono text-4xl font-bold leading-none tabular-nums">
            {formatInt(now)}
            <span className="font-sans text-lg font-bold tracking-normal"> approved</span>
          </p>{" "}
          <p className="mt-2 text-base">
            {`In the 7 days to ${words(weekTo)}, the newest week we've finished checking.${days.to > weekTo ? " The figure at the top of the page counts a newer 7 days that are still filling." : ""}`}
          </p>{" "}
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
        columns={columns(days, form, weekTo)}
        tone="green"
        label={`${named} in ${block}, by day`}
        first={monthDay(days.from) ?? ""}
        last={monthDay(days.to) ?? ""}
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
