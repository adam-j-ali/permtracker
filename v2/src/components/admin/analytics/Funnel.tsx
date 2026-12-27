import type { Growth } from "@convex/lib/growthShape";
import { BarRows } from "@/components/data/BarRows";
import { daysEnding, FUNNEL, sumOf } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { Part } from "./Part";
import { perHundred } from "./words";

export function Funnel({ growth }: { growth: Growth }) {
  const current = daysEnding(growth, 7, 1);
  const previous = daysEnding(growth, 7, 8);
  const steps = FUNNEL.map((s) => ({ ...s, now: sumOf(current, s.of), before: sumOf(previous, s.of) }));
  const rows = steps.map((s, i) => {
    const prior = i > 0 ? steps[i - 1]!.now : null;
    const rate = s.now !== null && prior ? `${perHundred(s.now, prior)} in the step above. ` : "";
    const before = s.before === null ? "Nothing to compare with yet" : `${formatInt(s.before)} in the 7 days before`;
    return { key: s.key, label: s.label, sub: `${rate}${before}`, value: s.now, text: s.now === null ? "" : formatInt(s.now), nullText: "not counted", tone: "blue" as const };
  });
  return (
    <Part id="funnel-h" title="From a lookup to an account" note="The last 7 whole days, ending yesterday. These are counts of each thing done, so one person can be in a step more than once.">
      {steps.every((s) => s.now === null) ? (
        <p className="text-base text-muted-foreground">Waiting for a full week of counts.</p>
      ) : (
        <BarRows rows={rows} label="Each step from a lookup to an added case" />
      )}
    </Part>
  );
}
