import { ChartTips } from "@/components/data/ChartTips";
import { ChartHit, hitSpan } from "@/components/data/ChartHit";
import { cn } from "@/lib/utils";
import type { TrendReading } from "@/lib/figureTrend";

/**
 * A figure's recent history as a small line, scaled to its own range and coloured by meaning (good, bad, or the info blue for neither). Its meaning is always said in words beside it (a TrendChip or the trend's text), so without `tips` the line is
 * decoration for the eye: hidden from screen readers. With `label` and a tip for every point, each point gives its day
 * and value on hover, tap or arrow key. Inside a link, leave them out. The colours are measured for the surface the
 * line sits on: the page's paper (the -ink tokens) or an ink panel (the on-ink tokens).
 */
const COLOUR = {
  paper: { good: "text-data-good-ink", bad: "text-data-bad-ink", neutral: "text-data-info-ink" },
  ink: { good: "text-primary-on-ink", bad: "text-data-bad-on-ink", neutral: "text-chart-blue" },
} as const;

/** The mark being read is outlined in --foreground (globals.css, .chart-tips), which an ink panel would swallow. */
const ON_INK = { paper: "", ink: "[--foreground:#fff]" } as const;

export function Sparkline({
  points,
  tone,
  surface = "paper",
  className,
  label,
  tips,
}: {
  points: number[];
  tone: TrendReading["tone"];
  surface?: keyof typeof COLOUR;
  className?: string;
  /** What the line shows, for the keyboard. */
  label?: string;
  /** What each point says when it's read, one per point, oldest first: "July 2026\n7.1 months". */
  tips?: readonly string[];
}) {
  if (points.length < 2) return null;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = hi - lo || 1;
  const step = 100 / (points.length - 1);
  const x = (i: number) => i * step;
  const d = points.map((v, i) => `${x(i).toFixed(1)},${(30 - ((v - lo) / span) * 26).toFixed(1)}`).join(" ");
  const line = <polyline points={d} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />;
  if (label && tips && tips.length === points.length) {
    return (
      <ChartTips label={label}>
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" role="group" aria-label={label} className={cn("h-8 w-full overflow-visible", COLOUR[surface][tone], ON_INK[surface], className)}>
          {line}
          {points.map((_, i) => (
            <ChartHit key={i} tip={tips[i]!} {...hitSpan(i, points.length, x, 0, 100)} y={0} height={32}>
              {/* The point being read: an upright rule, since the drawing is stretched and a ring would be an oval. */}
              <path d={`M${x(i).toFixed(1)} 0V32`} vectorEffect="non-scaling-stroke" />
            </ChartHit>
          ))}
        </svg>
      </ChartTips>
    );
  }
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" className={cn("h-8 w-full", COLOUR[surface][tone], className)}>
      {line}
    </svg>
  );
}
