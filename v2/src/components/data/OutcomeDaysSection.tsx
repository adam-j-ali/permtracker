import { monthDay, monthYear } from "@convex/lib/months";
import type { OutcomeDays } from "@/lib/db/outcomeDays";
import { WaitBars } from "@/components/data/WaitBars";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";

const NAMES = { denied: "Denied", withdrawn: "Withdrawn" } as const;

/** A day with its year, "Oct 1, 2023". */
function day(iso: string): string {
  return `${monthDay(iso) ?? iso}, ${iso.slice(0, 4)}`;
}

/**
 * How long a denial or a withdrawal took from filing: the answer in one sentence, a bar for each on one scale in its
 * status colour, then each one's middle half, count and dates in words.
 */
export function OutcomeDaysSection({ rows }: { rows: OutcomeDays[] }) {
  if (rows.length === 0) return null;
  const says = rows.map((r) => `${NAMES[r.status].toLowerCase()} cases had their answer within ${formatInt(r.p50)} days`);
  return (
    <section id="how-long" className="mt-12">
      <h2 className={SECTION_TITLE}>How long those answers took</h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">{`Half of the ${says.join(", and half of the ")}.`}</p>{" "}
      <WaitBars
        className="mt-5 max-w-3xl"
        label="Days from filing to the answer"
        rows={rows.map((r) => ({
          key: r.status,
          label: NAMES[r.status],
          days: r.p50,
          tone: r.status,
          tip: `${NAMES[r.status]}\nHalf within ${formatInt(r.p50)} days\nMiddle half ${formatInt(r.p25)} to ${formatInt(r.p75)} days\n${formatInt(r.cases)} cases`,
        }))}
      />{" "}
      <ul className="mt-4 max-w-3xl space-y-2 text-base text-soft">
        {rows.map((r) => (
          <li key={r.status}>
            {" "}
            {`${NAMES[r.status]}: the middle half took ${formatInt(r.p25)} to ${formatInt(r.p75)} days, over ${formatInt(r.cases)} cases filed ${monthYear(r.filedFrom)} to ${monthYear(r.filedTo)} and answered ${day(r.decidedFrom)} to ${day(r.decidedTo)}.`}
          </li>
        ))}
      </ul>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
        These are the cases in DOL&rsquo;s files. It isn&rsquo;t a prediction for any one case.
      </p>
    </section>
  );
}
