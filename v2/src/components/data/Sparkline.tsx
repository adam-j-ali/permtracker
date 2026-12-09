import { cn } from "@/lib/utils";
import type { TrendReading } from "@/lib/figureTrend";

/**
 * A figure's recent history as a small line, scaled to its own range and coloured by meaning (good, bad or the
 * same). Its meaning is always said in words beside it (a TrendChip or the trend's text), so the line is decoration
 * for the eye: hidden from screen readers. The colours are measured for the surface the line sits on: the page's
 * paper (the -ink tokens) or an ink panel (the on-ink tokens).
 */
const COLOUR = {
  paper: { good: "text-data-good-ink", bad: "text-data-bad-ink", neutral: "text-muted-foreground" },
  ink: { good: "text-primary-on-ink", bad: "text-data-bad-on-ink", neutral: "opacity-80" },
} as const;

export function Sparkline({
  points,
  tone,
  surface = "paper",
  className,
}: {
  points: number[];
  tone: TrendReading["tone"];
  surface?: keyof typeof COLOUR;
  className?: string;
}) {
  if (points.length < 2) return null;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = hi - lo || 1;
  const step = 100 / (points.length - 1);
  const d = points.map((v, i) => `${(i * step).toFixed(1)},${(30 - ((v - lo) / span) * 26).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" className={cn("h-8 w-full", COLOUR[surface][tone], className)}>
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
