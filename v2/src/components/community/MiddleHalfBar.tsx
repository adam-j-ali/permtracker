import type { ReactNode } from "react";

import type { SourceKind } from "@/lib/sourceKind";
import { cn } from "@/lib/utils";

/**
 * A step's days as a bar: the middle half of the cases as a band, the median as a solid tick, and any agency mark on
 * the same span as a dashed one, or a ring for what we measured ourselves. Each says its figure on hover. Drawn only (aria-hidden): the row or card around it says the figures in words.
 * `children` sit on the bar's own scale (the waiting side's home puts the person's own day there).
 */
export function MiddleHalfBar({
  s,
  pct,
  marks = [],
  children,
}: {
  s: { p25: number | null; median: number | null; p75: number | null };
  pct: (d: number) => string;
  marks?: readonly { name: string; days: number; value?: string; kind?: SourceKind }[];
  children?: ReactNode;
}) {
  return (
    <span aria-hidden="true" className="relative block h-5 border border-input bg-card">
      <span
        title={`Middle half: ${s.p25} to ${s.p75} days`}
        className="absolute inset-y-0 border-x-2 border-data-info-ink bg-chart-blue"
        style={{ left: pct(s.p25!), width: `calc(${pct(s.p75!)} - ${pct(s.p25!)})` }}
      />{" "}
      {marks.map((m) => (
        <span
          key={m.name}
          title={m.value ? `${m.name}: ${m.value}` : undefined}
          // The drawn mark is thin, so the hover area around it is 12px wide.
          className="absolute -inset-y-1.5 flex w-3 -translate-x-1/2 items-center justify-center"
          style={{ left: pct(m.days) }}
        >
          <span
            className={cn(
              m.kind === "measured" ? "size-3 rounded-full border-2 border-foreground bg-card" : "h-full w-0 border-l-2 border-dashed border-foreground",
            )}
          />
        </span>
      ))}{" "}
      <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-foreground ring-2 ring-card" style={{ left: pct(s.median!) }} />
      {children}
    </span>
  );
}
