import { Fragment } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * A small drawing of what a step's calculator answers with: its dates on a line, or bars set against each other.
 * It's an example and says so. No date and no figure is printed, so nothing here can be read as the reader's answer.
 */
export type Sketch =
  | { dates: readonly string[]; /** The stop that stands for the reader. */ you?: number }
  | { bars: readonly (readonly [label: string, length: number])[]; you?: number };

export function CalculatorSketch({ sketch }: { sketch: Sketch }) {
  return (
    <figure className="border-2 border-border bg-card p-4">
      <figcaption className="mb-3 text-sm font-semibold text-muted-foreground">Example of an answer</figcaption>{" "}
      {"dates" in sketch ? (
        <ol>
          {sketch.dates.map((label, i) => (
            <Fragment key={label}>
              {" "}
              <li className="relative flex gap-3 pb-3 last:pb-0">
                {i < sketch.dates.length - 1 ? (
                  <span aria-hidden="true" className="absolute bottom-0 left-[7px] top-4 w-0.5 bg-border" />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn("mt-0.5 size-4 shrink-0 border-2 border-foreground", i === sketch.you ? "bg-primary" : "bg-chart-blue")}
                />
                <span className={cn("min-w-0 text-sm leading-snug", i === sketch.you && "font-bold")}>{keepWhole(label)}</span>
              </li>
            </Fragment>
          ))}
        </ol>
      ) : (
        <ul className="space-y-2.5">
          {sketch.bars.map(([label, length], i) => (
            <Fragment key={label}>
              {" "}
              <li>
                <p className={cn("text-sm leading-snug", i === sketch.you && "font-bold")}>{keepWhole(label)}</p>
                <div aria-hidden="true" className="mt-1 h-2.5 bg-sage">
                  <div className={cn("h-full", i === sketch.you ? "bg-primary" : "bg-chart-blue")} style={{ width: `${length}%` }} />
                </div>
              </li>
            </Fragment>
          ))}
        </ul>
      )}
    </figure>
  );
}
