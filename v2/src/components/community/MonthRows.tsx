import { formatDays, formatInt } from "@/lib/format";
import type { StepMonth } from "@/lib/reportedSummary";
import { monthTick } from "@convex/lib/months";

const UNITS = { person: ["person", "people"], case: ["case", "cases"] } as const;

/** Each month with anyone in it on its own; months in a row with nobody are one run. */
export function runsOf(months: readonly StepMonth[]): StepMonth[][] {
  const runs: StepMonth[][] = [];
  for (const m of months) {
    const last = runs.at(-1);
    if (m.n === 0 && last?.[0]!.n === 0) last.push(m);
    else runs.push([m]);
  }
  return runs;
}

const tick = (m: StepMonth) => monthTick(`${m.month}-01`)!;

/**
 * Months one under another: a bar of how many each held, the count, and the days half of them waited. A run of months
 * with nobody is one short line.
 */
export function MonthRows({
  months,
  today,
  unit = "person",
  none = "nobody",
}: {
  months: readonly StepMonth[];
  /** The day it is, to mark this month "so far"; left out, no month is marked. */
  today?: string;
  unit?: keyof typeof UNITS;
  /** What an empty month says. */
  none?: string;
}) {
  const most = Math.max(...months.map((m) => m.n), 1);
  const [one, many] = UNITS[unit];
  return (
    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 text-base text-foreground [&>*]:min-w-0">
      {runsOf(months).map((run) => {
        const m = run[0]!;
        if (m.n === 0) {
          const ends = [...run].sort((a, b) => a.month.localeCompare(b.month));
          const span = run.length === 1 ? tick(m) : `${tick(ends[0]!)} to ${tick(ends.at(-1)!)}`;
          return (
            <div key={m.month} className="col-span-3 text-sm text-muted-foreground">
              <dt className="inline">{`${span}:`}</dt> <dd className="inline">{`${none} `}</dd>
            </div>
          );
        }
        return (
          <div key={m.month} className="col-span-3 grid grid-cols-subgrid items-center [&>*]:min-w-0">
            <dt className="whitespace-nowrap">
              {tick(m)}
              {m.month === today?.slice(0, 7) ? <span className="block text-sm text-muted-foreground"> so far</span> : null}
            </dt>{" "}
            <dd className="contents">
              <span aria-hidden="true" className="block h-5 border border-input bg-card">
                <span className="block h-full bg-chart-blue" style={{ width: `${Math.round((m.n / most) * 1000) / 10}%` }} />
              </span>{" "}
              <span className="text-right tabular-nums">
                <span className="block font-bold">{`${formatInt(m.n)} ${m.n === 1 ? one : many}`}</span>{" "}
                <span className="block text-sm text-muted-foreground">{m.median === null ? "too few for a median" : `half in ${formatDays(m.median)}`}</span>
              </span>
            </dd>{" "}
          </div>
        );
      })}
    </dl>
  );
}
