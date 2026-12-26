/**
 * The green card road as an email draws it once a step lands: that step done, the one after it next, the rest ahead.
 * Only where the finished step says which road it is. An approved I-140 starts its own strip, because one filed without
 * a PERM (EB-1, a national interest waiver) never had the steps before it.
 */
import type { StripStep } from "../emails/components/StepStrip";

const AFTER = {
  wage: [["Wage"], "PERM", ["I-140", "Green card"]],
  perm: [["Wage", "PERM"], "I-140", ["Green card"]],
  i140: [["I-140"], "Visa bulletin", ["Green card"]],
} as const;

/** The strip with `step` just finished. */
export function roadAfter(step: keyof typeof AFTER): StripStep[] {
  const [done, next, ahead] = AFTER[step];
  return [
    ...done.map((name) => ({ name, state: "done" as const })),
    { name: next, state: "next" as const },
    ...ahead.map((name) => ({ name, state: "ahead" as const })),
  ];
}
