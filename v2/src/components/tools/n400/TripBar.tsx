/**
 * The years USCIS counts as one bar: days in the US in green, each trip over it where it fell, dark when it's six
 * months or less, yellow over that, red at a year or more. The rows under it say each trip in words.
 */
import { Fragment } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import type { TripsCheck } from "@/lib/perm";
import { daysBetween } from "@/lib/time";
import { cn } from "@/lib/utils";

const KEY = [
  { tone: "bg-chart-green", label: "In the US" },
  { tone: "bg-foreground", label: "Trip of 180 days or less" },
  { tone: "bg-chart-yellow", label: "Over 180 days" },
  { tone: "bg-chart-red", label: "A year or more" },
] as const;

const FILL = { fine: "bg-foreground", presumed: "bg-chart-yellow", breaks: "bg-chart-red", outside: "" } as const;

export function TripBar({ check, filingOn }: { check: TripsCheck; filingOn: string }) {
  const at = (day: string) => Math.min(100, Math.max(0, (daysBetween(check.periodStart, day) / check.periodDays) * 100));
  const years = Array.from(
    { length: Number(filingOn.slice(0, 4)) - Number(check.periodStart.slice(0, 4)) },
    (_, i) => `${Number(check.periodStart.slice(0, 4)) + i + 1}-01-01`,
  );
  return (
    <figure className="mt-4">
      <div
        role="img"
        aria-label={`${check.presentDays.toLocaleString("en-US")} days in the US and ${check.daysAbroad.toLocaleString("en-US")} abroad in the years counted.`}
        className="relative h-10 w-full overflow-hidden border-2 border-border bg-chart-green"
      >
        {check.trips.map((t, i) =>
          t.verdict === "outside" ? null : (
            <span
              key={i}
              className={cn("absolute inset-y-0 min-w-0.5", FILL[t.verdict])}
              style={{ left: `${at(t.left)}%`, width: `${Math.max(0, at(t.returned) - at(t.left))}%` }}
            />
          ),
        )}
      </div>{" "}
      <div aria-hidden="true" className="relative h-6 text-sm text-muted-foreground">
        {years.map((y) => (
          <Fragment key={y}>
            {" "}
            <span className="absolute -translate-x-1/2 border-l-2 border-border pl-1 tabular-nums" style={{ left: `${at(y)}%` }}>
              {y.slice(0, 4)}
            </span>
          </Fragment>
        ))}
      </div>{" "}
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {KEY.map((k) => (
          <span key={k.label} className="inline-flex items-center gap-2">
            <span className={cn("h-3 w-3 border border-input", k.tone)} aria-hidden="true" /> <KeepWhole>{k.label}</KeepWhole>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
