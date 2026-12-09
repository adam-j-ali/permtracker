import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import type { TrendSeries } from "@/lib/figureTrend";

/**
 * A step's figure as the answer to its biggest question, one rule for the homepage's road and each step's own page:
 * where the question is "how long" and the headline is a count, the step answers with its wait (PERM's median wait,
 * DOL's wage request wait), the history riding with the wait; every other step answers with its headline figure.
 */
export interface StepAnswerValue {
  value: string;
  label: string;
  trend?: TrendSeries;
}

export function answerOf(key: string, h: OfficialHeadline): StepAnswerValue {
  if ((key === "perm" || key === "pwd") && h.wait) return h.wait;
  return { value: h.value, label: h.label, trend: h.trend };
}
