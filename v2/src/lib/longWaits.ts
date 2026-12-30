/**
 * "How many people have waited over a year?", in words: made here once, for each form's page, its questions, a saved
 * case's own line and the assistant. The count is `longWaits` (convex/lib/sampleMonths.ts). Pure.
 */
import { formatInt, formatPercent } from "@/lib/format";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import type { LongWaits as LongWaitsFigure } from "@convex/lib/sampleMonths";
import { I485_KINDS_LINE, mixesKinds } from "@/lib/i485Kinds";

export const longWaitsShare = (w: LongWaitsFigure) => formatPercent(w.share, 0);
/** A sampled month makes the total an estimate, and a count to the last case would say more than it knows. */
const about = (n: number) => formatInt(n >= 10_000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100);

/** The spans a reader can pick, in months; a year is the one the questions and other pages use. */
export const LONG_WAIT_SPANS = [6, 12, 24] as const;
export const longWaitsSpan = (months: number) => (months === 12 ? "a year" : months === 24 ? "2 years" : `${months} months`);

export const longWaitsQuestion = (form: string, months = 12) => `How many ${form}s have waited over ${longWaitsSpan(months)}?`;
export const longWaitsAnswer = (form: string, w: LongWaitsFigure, months = 12) =>
  `About ${about(w.overYear)} ${withIoeNumbers(`${form}s`)} filed over ${longWaitsSpan(months)} ago are still open. That's ${longWaitsShare(w)} of the ones open now.${mixesKinds(form) ? ` ${I485_KINDS_LINE}` : ""}`;
