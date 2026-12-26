/**
 * The visa step for the emails and Telegram, which can't call the site's /api/bulletin-line: whether a visa number is
 * available for a case, its priority date against the newest bulletin's Final Action chart, the chart the site reads
 * too (src/lib/visaAvailability.ts visaCurrentOf). A filed I-485 never stands in for it: USCIS often takes I-485s by
 * the Dates for Filing chart, and a filer can then wait years for Final Action.
 */

import { bulletinLineOf, caseBasisOf, type GreenCardFields } from "../perm/greenCard";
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

/** Whether the case's I-485 takes a visa number: every employment road, and a family one but an immediate relative's. */
export function takesVisaNumber(c: object): boolean {
  const f = c as GreenCardFields;
  const basis = caseBasisOf(f);
  return basis === "employment" || (basis === "family" && f.familyCategory !== "IR");
}

/** Whether the bulletin has a cutoff to read for the case: it stands in a line and has a priority date. */
export function hasBulletinPlace(c: object): boolean {
  return bulletinLineOf(c as GreenCardFields) !== null && casePriorityDate(c as Parameters<typeof casePriorityDate>[0]) !== null;
}

/**
 * Each case with the visa step read (`visaCurrent`). A case with a place in the bulletin that couldn't be read for it
 * carries `visaUnread`, as on the site: its visa step stays open and a pending I-485 is never dated.
 */
export function withFinalAction<T extends object>(cases: readonly T[], chart: FinalActionChart | null): T[] {
  return cases.map((c) => {
    const current = finalActionCurrent(c, chart);
    if (current !== null) return { ...c, visaCurrent: current };
    return hasBulletinPlace(c) ? { ...c, visaUnread: true } : c;
  });
}
