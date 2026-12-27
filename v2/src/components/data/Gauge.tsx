import type { ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { cn } from "@/lib/utils";

const W = 200;
const MID = { x: 100, y: 98 };
const OUTER = 95;
const INNER = 71;

const at = (r: number, share: number): string => {
  const a = Math.PI * (1 + share);
  return `${(MID.x + r * Math.cos(a)).toFixed(2)} ${(MID.y + r * Math.sin(a)).toFixed(2)}`;
};

/** The half ring from `from` to `to`, as shares of it, left to right. */
const band = (from: number, to: number): string =>
  `M ${at(OUTER, from)} A ${OUTER} ${OUTER} 0 0 1 ${at(OUTER, to)} L ${at(INNER, to)} A ${INNER} ${INNER} 0 0 0 ${at(INNER, from)} Z`;

/**
 * One share of a limit or of the way to an end, as a half ring filling from the left: days used of the days allowed, a
 * wait so far of the wait expected, a chance out of a hundred. Its figure stands inside it, so the picture says its own
 * number; `tip` is what a pointer or a finger reads. For parts that add up to a whole it's a ring (RingChart).
 */
export function Gauge({
  share,
  label,
  tip,
  color = "var(--primary)",
  rest = "var(--muted)",
  children,
  className,
}: {
  /** 0 to 1. Past 1 it's drawn full. */
  share: number;
  /** The whole picture in a sentence, read in place of the drawing. */
  label: string;
  /** The readout, its lines split by "\n"; the label when there's none. */
  tip?: string;
  /** The filled part: lime for the reader's own. */
  color?: string;
  /** What's left. */
  rest?: string;
  /** Inside it: a RingFigure. */
  children: ReactNode;
  className?: string;
}): ReactNode {
  const filled = Math.min(1, Math.max(0, share));
  return (
    <ChartTips label={label} className={cn("w-full max-w-48", className)}>
      <div className="relative" data-tip={tip ?? label}>
        <svg viewBox={`0 0 ${W} 102`} className="block h-auto w-full" aria-hidden="true">
          {filled < 1 ? <path d={band(filled, 1)} style={{ fill: rest, stroke: "var(--foreground)" }} strokeWidth={1.75} strokeLinejoin="round" /> : null}
          {filled > 0 ? <path d={band(0, filled)} style={{ fill: color, stroke: "var(--foreground)" }} strokeWidth={1.75} strokeLinejoin="round" /> : null}
        </svg>
        <div className="pointer-events-none absolute inset-x-[16%] bottom-0 flex flex-col items-center text-center">{children}</div>
      </div>
    </ChartTips>
  );
}
