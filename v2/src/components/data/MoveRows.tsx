import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface MoveBarRow {
  key: string;
  label: string;
  from: number;
  to: number;
}

/**
 * How much each count rose or fell between two readings: a fall runs left of the upright line and a rise runs right of
 * it, on one scale, with the signed change printed on the row.
 */
export function MoveRows({ rows, label, className }: { rows: readonly MoveBarRow[]; label: string; className?: string }) {
  const moved = rows.map((r) => ({ ...r, delta: r.to - r.from }));
  const fall = Math.max(0, ...moved.map((r) => -r.delta));
  const rise = Math.max(0, ...moved.map((r) => r.delta));
  const span = fall + rise;
  if (span <= 0) return null;
  const pct = (n: number) => `${Math.round((n / span) * 1000) / 10}%`;
  return (
    <ChartTips label={label} className={className}>
      <ul className="space-y-3">
        {moved.map((r) => {
          const signed = `${r.delta > 0 ? "+" : r.delta < 0 ? "−" : ""}${formatInt(Math.abs(r.delta))}`;
          return (
            <Fragment key={r.key}>
              {" "}
              <li data-tip={`${r.label}\n${signed}\n${formatInt(r.from)} to ${formatInt(r.to)}`}>
                <span className="flex items-baseline justify-between gap-x-4 text-base">
                  <span className="min-w-0 font-semibold">{keepWhole(r.label)}</span>{" "}
                  <span className="shrink-0 font-bold tabular-nums">{signed}</span>
                </span>{" "}
                <span className="block text-sm text-muted-foreground">{`${formatInt(r.from)} to ${formatInt(r.to)}`}</span>{" "}
                <span aria-hidden="true" className="relative mt-1 block h-4 bg-sage">
                  {r.delta === 0 ? null : (
                    <span
                      className={cn("absolute inset-y-0 block", r.delta < 0 ? "border-l-[3px] border-data-good-ink bg-chart-green" : "border-r-[3px] border-data-warn-ink bg-chart-yellow")}
                      style={r.delta < 0 ? { left: pct(fall + r.delta), width: pct(-r.delta) } : { left: pct(fall), width: pct(r.delta) }}
                    />
                  )}
                  <span className="absolute -inset-y-0.5 block w-[2px] -translate-x-1/2 bg-foreground" style={{ left: pct(fall) }} />
                </span>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </ChartTips>
  );
}
