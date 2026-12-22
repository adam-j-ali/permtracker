/**
 * "How many people have waited over a year?", in words: made here once, for each form's page, its questions, a saved
 * case's own line and the assistant. The count is `longWaits` (convex/lib/sampleMonths.ts). Pure.
 */
import { formatInt, formatPercent } from "@/lib/format";
import type { LongWaits as LongWaitsFigure } from "@convex/lib/sampleMonths";

export const longWaitsShare = (w: LongWaitsFigure) => formatPercent(w.share, 0);
/** A sampled month makes the total an estimate, and a count to the last case would say more than it knows. */
const about = (n: number) => formatInt(n >= 10_000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100);

export const longWaitsQuestion = (form: string) => `How many ${form}s have waited over a year?`;
export const longWaitsAnswer = (form: string, w: LongWaitsFigure) =>
  `About ${about(w.overYear)} online ${form}s filed over a year ago are still open. That's ${longWaitsShare(w)} of the ones open now.`;
