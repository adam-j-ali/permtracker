import { ColumnChart } from "@/components/numbers/ColumnChart";
import type { FormDays } from "@/lib/decisionsOverTime";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { settledThrough } from "@/lib/uscisMonthPace";
import { dayFromNumber, dayNumber } from "@convex/lib/time";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The most days the chart holds: more are thinner than a finger on a phone. */
const DAYS_SHOWN = 31;

const words = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Approved and denied on each day our sample counted, every form together, stacked in the site's status colours. The
 * newest days are drawn as still filling, and a day the list below can show opens it.
 */
export function DecisionsByDay({ days, picked, hrefFor }: { days: FormDays; picked: string; hrefFor: (day: string) => string | null }) {
  const start = dayNumber(days.from);
  const newest = dayNumber(days.to);
  const settled = settledThrough(days);
  const columns = days.days.slice(-DAYS_SHOWN).map(([approved, denied], i, shown) => {
    const n = newest - (shown.length - 1 - i);
    const iso = dayFromNumber(Math.max(start, n));
    const href = hrefFor(iso);
    return {
      key: iso,
      value: approved + denied,
      label: words(iso),
      tip: `${words(iso)}\n${formatInt(approved)} approved\n${formatInt(denied)} denied`,
      now: iso === picked,
      partial: iso > settled,
      ...(href ? { href } : {}),
      parts: [
        { value: approved, fill: CASE_STATUS_MARK.good, label: "Approved" },
        { value: denied, fill: CASE_STATUS_MARK.bad, label: "Denied" },
      ],
    };
  });
  if (columns.length < 2) return null;
  return (
    <section aria-labelledby="by-day-title" className="mt-10">
      <h2 id="by-day-title" className={SECTION_TITLE}>
        Approved and denied each day
      </h2>{" "}
      <div aria-hidden="true" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className={`size-3 border border-foreground ${CASE_STATUS_MARK.good}`} /> Approved
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className={`size-3 border border-foreground ${CASE_STATUS_MARK.bad}`} /> Denied
        </span>
      </div>{" "}
      <ColumnChart
        className="mt-3 max-w-3xl"
        columns={columns}
        label="USCIS cases our sample saw approved or denied each day, every form"
        first={columns[0]!.label}
        last={columns.at(-1)!.label}
        unit="cases"
        partialKey="Still filling"
      />{" "}
      <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
        The dates are the ones on USCIS&apos;s notices, so a quiet weekend is USCIS&apos;s, not a gap in our checks. An oath
        ceremony notice prints no date, so it counts on the last day USCIS was open before we saw it.
      </p>
    </section>
  );
}
