import { cn } from "@/lib/utils";

import { WageAxis } from "./WageAxis";

/** Room left at each end of the ruler, as a share of the span it shows. */
const PAD = 0.08;

/** One ruler of dollars: the range most or half of the offers fell in, shaded, and one mark on it. */
export function WageRuler({ low, high, from, to, mark, label, markClass = "bg-foreground", className }: {
  low: number;
  high: number;
  from: number;
  to: number;
  mark: number;
  /** The whole picture in words, for a screen reader. */
  label: string;
  markClass?: string;
  className?: string;
}) {
  const pad = Math.max(1, (high - low) * PAD);
  const lo = Math.max(0, low - pad);
  const hi = high + pad;
  const at = (v: number) => ((v - lo) / Math.max(1, hi - lo)) * 100;
  return (
    <div role="img" aria-label={label} className={cn("mt-5", className)}>
      <div aria-hidden="true" className="relative h-8 border-2 border-foreground bg-sage">
        <div className="absolute inset-y-0 bg-data-info" style={{ left: `${at(from)}%`, width: `${at(to) - at(from)}%` }} />
        <div className={cn("absolute -inset-y-2 -translate-x-1/2", markClass)} style={{ left: `${at(mark)}%` }} />
      </div>
      <div aria-hidden="true">
        <WageAxis domain={[lo, hi]} ticks={4} className="border-t-0" />
      </div>
    </div>
  );
}
