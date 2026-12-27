import { figuresOf, groundColor, RingChart, RingFigure, type RingPart } from "@/components/data/RingChart";
import { RELIEF_OR_PROTECTION, type outcomeRows } from "@/lib/eoirCourts";
import { formatInt } from "@/lib/format";

type Outcomes = ReturnType<typeof outcomeRows>;

const countOf = (outcomes: Outcomes) => outcomes.reduce((sum, o) => sum + o.n, 0);

/**
 * How a year's removal decisions ended, as a ring with the decisions in its middle: the country's, one court's or one
 * judge's. Relief and protection are one part, as in the line people share, with each one's own count under it.
 */
export function DecisionEnds({ label, outcomes }: { label: string; outcomes: Outcomes }) {
  const granted = outcomes.filter((o) => RELIEF_OR_PROTECTION.has(o.key));
  const parts = outcomes.flatMap((o): RingPart[] => {
    const color = groundColor(o.tone);
    if (o.key === "protection") return [];
    if (o.key !== "relief") return [{ key: o.key, label: o.label, value: o.n, color }];
    const value = countOf(granted);
    return [{ key: o.key, label: "Relief or protection granted", value, color, note: value > 0 ? figuresOf(granted.map((g) => ({ label: g.label, value: g.n }))) : undefined }];
  });
  return (
    <RingChart label={label} shares zeros className="max-w-2xl" parts={parts}>
      <RingFigure figure={formatInt(countOf(outcomes))} words="decisions" />
    </RingChart>
  );
}
