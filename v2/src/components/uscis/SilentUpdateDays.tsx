import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getSilentUpdateDays } from "@/lib/db/reportedSummary";
import { SILENT_ONLY } from "@/lib/uscis/accountCodes";
import { formatInt, lowerFirst } from "@convex/lib/format";
import { longDate, monthDay } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * Which days USCIS touched cases quietly: for each of the last 60 days, how many people in the public community sheets
 * noted a silent update (scripts/lib_reported_summary.py silent_update_view; each person once a day). A busy day shows
 * as a tall column; it says only that USCIS's timestamp moved, never what was done. Nothing until the hourly build
 * has made it, or under its floor of people.
 */
export async function SilentUpdateDays() {
  const view = await getSilentUpdateDays();
  if (!view || view.days.length === 0) return null;
  const columns: Column[] = view.days.map((d, i) => ({
    key: d.day,
    value: d.people,
    label: monthDay(d.day) ?? d.day,
    tip: `${monthDay(d.day) ?? d.day}\n${formatInt(d.people)} ${d.people === 1 ? "person" : "people"}`,
    // Today is still filling, so it never reads as a quiet day.
    now: i === view.days.length - 1,
    partial: i === view.days.length - 1,
  }));
  const busiest = view.days.reduce((a, b) => (b.people > a.people ? b : a));
  return (
    <section id="silent-days" className="mt-12 max-w-4xl scroll-mt-28" aria-labelledby="silent-days-h">
      <h2 id="silent-days-h" className={SECTION_TITLE}>
        Which days USCIS updated cases silently
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>
          {`A silent update means ${lowerFirst(SILENT_ONLY)}. Each column is how many people in public community sheets noted one that day, each person once. The busiest of the last 60 days was ${longDate(busiest.day)}, with ${formatInt(busiest.people)}.`}
        </KeepWhole>
      </p>{" "}
      <ColumnChart
        columns={columns}
        label="People who noted a silent update, each day"
        first={columns[0]!.label}
        last={columns[columns.length - 1]!.label}
        unit="people"
        tone="blue"
        className="mt-4"
      />{" "}
      <p className="mt-2 text-sm text-soft">
        <KeepWhole>{`${formatInt(view.people)} people, as of ${longDate(view.asOf)}. Self-reported and unchecked.`}</KeepWhole>
      </p>
    </section>
  );
}
