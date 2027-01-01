import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { formatInt } from "@/lib/format";
import { closedLine, dayName, monthOutcomes, soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";

/**
 * The month's share of today's decisions so far and of the last whole day: the reading every surface prints, so the
 * month never says "no change" while the board and the homepage count its cases decided today.
 */
export function MonthToday({ reading, month, label, now, reached = true }: {
  reading: TodaySoFar;
  month: string;
  label: string;
  now: number;
  /** DOL is working the month or has been through it. Before that, a day none of its cases came out has nothing to say. */
  reached?: boolean;
}) {
  // On a day DOL is closed the last working day stands alone, unless one of the month's cases came out anyway.
  const quiet = reading.last !== null && closedLine(reading.day, 0, now) !== null && monthOutcomes(reading.today, month).decided === 0;
  const cells = [
    ...(reading.today && !quiet ? [{ key: "today", head: soFarLabel(reading, now), o: monthOutcomes(reading.today, month) }] : []),
    ...(reading.last ? [{ key: "last", head: `${dayName(reading.last.day)}, the whole day`, o: monthOutcomes(reading.last, month), href: `/perm-updates/${reading.last.day}` }] : []),
  ];
  if (cells.length === 0 || (!reached && cells.every((c) => c.o.decided === 0))) return null;
  return (
    <section aria-label={`Cases filed in ${label} that DOL decided ${quiet ? "on its last working day" : "today"}`} className="max-lg:mt-6">
      {/* One under the other beside the month's ring on a wide screen, side by side under it on a tablet. */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:gap-6 [&>*]:min-w-0">
        {cells.map((c) => (
          <Fragment key={c.key}>
            {" "}
            <div className="border-l-4 border-border pl-3">
              <dt className="text-sm font-bold">{c.head}</dt>{" "}
              <dd className="m-0 font-heading text-2xl font-bold tabular-nums">
                {formatInt(c.o.decided)} <span className="text-base font-normal">{`${label} ${c.o.decided === 1 ? "case" : "cases"} decided`}</span>
              </dd>{" "}
              <dd className="m-0 text-sm text-soft">
                {`${formatInt(c.o.certified)} certified, ${formatInt(c.o.denied)} denied, ${formatInt(c.o.withdrawn)} withdrawn`}
                {"href" in c && c.href ? (
                  <>
                    {". "}
                    <IntentLink href={c.href} className="link -my-3 inline-flex min-h-11 items-center">
                      That day&apos;s cases
                    </IntentLink>
                  </>
                ) : null}
              </dd>
            </div>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}
