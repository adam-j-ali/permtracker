import { Fragment } from "react";

import { worstBand, type WageBandRate } from "@/lib/wageLadder";
import { cn } from "@/lib/utils";
import { ChartTips } from "@/components/data/ChartTips";

/**
 * One block of the denial-by-wage drawing: each band's denial rate as a bar on the block's shared scale, the decided
 * cases behind it, and its 95% interval; the block's highest rate outlined. Drawn by DenialByWageBand and by the year
 * picker (WageBandYearPicker), so a year reads the same wherever it's shown.
 */
export function WageBandPanel({
  title,
  bands,
  max,
  note,
}: {
  title: string;
  bands: WageBandRate[];
  max: number;
  note: string;
}) {
  const worst = worstBand(bands);
  return (
    <div className="bg-sage p-4 border-2 border-border">
      <p className="text-sm font-bold text-muted-foreground">
        {title}
      </p>{" "}
      <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>{" "}
      <ChartTips label={`Denial rate by wage band, ${title}`} className="mt-3">
      <ul className="space-y-2">
        {bands.map((b) => {
          const isWorst = worst != null && b.from === worst.from;
          return (
            // Keyed Fragment with a trailing space: array items render with
            // NOTHING between them, so "20,120" glues to "FY2025".
            <Fragment key={b.from}>
            <li
              data-tip={[
                `${title}: ${b.band}`,
                b.deniedPct === null
                  ? "Rate withheld, too few decided cases"
                  : `${b.deniedPct.toFixed(2)}% denied`,
                `${b.denied.toLocaleString("en-US")} denied of ${b.decided.toLocaleString("en-US")} decided`,
                b.interval ? `95% interval ${b.interval.lo.toFixed(2)} to ${b.interval.hi.toFixed(2)}%` : null,
                isWorst ? "The highest rate in this block" : null,
              ]
                .filter(Boolean)
                .join("\n")}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">{b.band}</span>{" "}
                <span className="font-mono text-sm font-bold tabular-nums text-muted-foreground">
                  {b.deniedPct === null ? "withheld" : `${b.deniedPct.toFixed(2)}%`}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-3 min-w-0 flex-1 border-input bg-background border">
                  {b.deniedPct === null ? null : (
                    <div
                      // The worst band in each panel is outlined rather than
                      // recoloured. A second colour would have to mean a
                      // second thing, and "highest in this panel" is the same
                      // measurement, marked.
                      className={cn(
                        // Denials in the soft red; the worst band edged in the
                        // red's ink (round 3: no black marks).
                        "h-full bg-chart-red",
                        isWorst && "outline-2 outline-offset-0 outline-data-bad-ink",
                      )}
                      style={{
                        width: `${Math.min(100, (b.deniedPct / max) * 100)}%`,
                      }}
                    />
                  )}
                </div>
                <span className="w-20 shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground">
                  {b.decided.toLocaleString("en-US")}
                </span>
              </div>
              {/* The interval sits with its own rate, not in a footnote. It is
                  what separates "this band is worse" from "this band looks
                  worse": in FY2025 and FY2026 the $60k-$80k interval clears
                  the sub-$60k interval entirely, so the hump is a measurement
                  rather than an impression. */}
              {b.interval ? (
                <p className="mt-0.5 font-mono text-sm tabular-nums text-muted-foreground">
                  95% interval {b.interval.lo.toFixed(2)} to{" "}
                  {b.interval.hi.toFixed(2)}%
                </p>
              ) : null}
            </li>{" "}
            </Fragment>
          );
        })}
      </ul>
      </ChartTips>
    </div>
  );
}
