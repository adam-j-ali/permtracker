import { monthDay, monthYear } from "@convex/lib/months";
import type { OutcomeDays } from "@/lib/db/outcomeDays";
import { SpreadBar } from "@/components/data/FigureVisual";
import { SECTION_TITLE } from "@/lib/pageTitle";

const NAMES = { denied: "Denied", withdrawn: "Withdrawn" } as const;

/** A day with its year, "Oct 1, 2023". */
function day(iso: string): string {
  return `${monthDay(iso) ?? iso}, ${iso.slice(0, 4)}`;
}

export function OutcomeDaysSection({ rows }: { rows: OutcomeDays[] }) {
  if (rows.length === 0) return null;
  return (
    <section id="how-long" className="mt-12">
      <h2 className={SECTION_TITLE}>How long those answers took</h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        Days from filing to the answer, for the cases in DOL&rsquo;s files. Half took the median or less. It isn&rsquo;t a
        prediction for any one case.
      </p>
      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {rows.map((r) => (
          <li key={r.status} className="border-2 border-border bg-card p-5">
            {" "}
            <h3 className="font-heading text-lg font-bold">{NAMES[r.status]}</h3>{" "}
            <p className="mt-2 font-heading text-4xl font-bold tabular-nums">{`${r.p50.toLocaleString("en-US")} days`}</p>{" "}
            <div className="mt-3">
              <SpreadBar p25={r.p25} median={r.p50} p75={r.p75} max={Math.max(...rows.map((x) => x.p75))} />
            </div>{" "}
            <p className="mt-1 text-base text-soft">
              {`Median. The middle half took ${r.p25.toLocaleString("en-US")} to ${r.p75.toLocaleString("en-US")} days.`}
            </p>{" "}
            <p className="mt-3 text-base text-soft">
              {`${r.cases.toLocaleString("en-US")} cases filed ${monthYear(r.filedFrom)} to ${monthYear(r.filedTo)}, answered ${day(r.decidedFrom)} to ${day(r.decidedTo)}.`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
