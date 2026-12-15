/**
 * The visa step for the emails and Telegram, which can't call the site's /api/bulletin-line: whether a visa number is
 * available for a case, its priority date against the newest bulletin's Final Action chart, the chart the site reads
 * too (src/lib/visaAvailability.ts visaCurrentOf). A filed I-485 never stands in for it: USCIS often takes I-485s by
 * the Dates for Filing chart, and a filer can then wait years for Final Action.
 */

import { bulletinLineOf, type GreenCardFields } from "../perm/greenCard";
import { casePriorityDate, parseCutoff } from "../perm/calculators/priorityDate";
import { daysBetween } from "../time";

/** The newest bulletin's Final Action chart as visa_bulletins stores it: category, then country, then the cell. */
export type FinalActionChart = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** True when current, false when not (or "U"), null when the case or its cell can't be read. */
export function finalActionCurrent(c: object, chart: FinalActionChart | null): boolean | null {
  if (!chart) return null;
  const f = c as GreenCardFields & Parameters<typeof casePriorityDate>[0];
  const line = bulletinLineOf(f);
  const pd = casePriorityDate(f);
  if (!line || !pd) return null;
  const cutoff = parseCutoff(chart[line.category]?.[line.country]);
  if (!cutoff) return null;
  if (cutoff.kind === "current") return true;
  if (cutoff.kind === "unavailable") return false;
  // "Earlier than the final action date": the cutoff day itself isn't current (estimatePriorityDate's rule).
  return daysBetween(pd.date, cutoff.iso) > 0;
}

/** Each case with the visa step read, when the chart was read; unread, the cases as they were (the step stays open). */
export function withFinalAction<T extends object>(cases: readonly T[], chart: FinalActionChart | null): T[] {
  if (!chart) return [...cases];
  return cases.map((c) => ({ ...c, visaCurrent: finalActionCurrent(c, chart) }));
}
