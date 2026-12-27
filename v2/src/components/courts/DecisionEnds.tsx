import { groundColor, RingChart, RingFigure } from "@/components/data/RingChart";
import type { outcomeRows } from "@/lib/eoirCourts";
import { formatInt } from "@/lib/format";

/** How a year's removal decisions ended, as a ring with the decisions in its middle: the country's, one court's or one judge's. */
export function DecisionEnds({ label, outcomes }: { label: string; outcomes: ReturnType<typeof outcomeRows> }) {
  return (
    <RingChart
      label={label}
      shares
      zeros
      className="max-w-2xl"
      parts={outcomes.map((o) => ({ key: o.key, label: o.label, value: o.n, color: groundColor(o.tone) }))}
    >
      <RingFigure figure={formatInt(outcomes.reduce((sum, o) => sum + o.n, 0))} words="decisions" />
    </RingChart>
  );
}
