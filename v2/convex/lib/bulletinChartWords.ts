/**
 * The visa bulletin's two charts in words. An alert follows one of them: final action dates (when a visa can be issued
 * or a green card approved), which every alert followed first and a row with no chart still means, or dates for filing
 * (when the paperwork can go in, in a month the agency accepts that chart).
 *
 * USCIS picks the chart it accepts for an I-485 each month, once for employment lines and once for family ones, on its
 * own page. `uscisChartSentence` says it with the month USCIS named, and says nothing when its notice wasn't read: one
 * month's choice never stands in for another's.
 */
import { v } from "convex/values";

import { isFamilyLine } from "./bulletinLineNames";
import { monthYear } from "./months";

/** The chart an alert follows when it isn't final action. */
export const FILING_CHART = "filing" as const;
export type AlertChart = typeof FILING_CHART;
export const alertChartValidator = v.optional(v.literal(FILING_CHART));

/** "final-action cutoff" or "dates-for-filing cutoff". */
export function cutoffName(chart: AlertChart | undefined): string {
  return chart === FILING_CHART ? "dates-for-filing cutoff" : "final-action cutoff";
}

/** The chart as an email's stamp names it. */
export function chartName(chart: AlertChart | undefined): string {
  return chart === FILING_CHART ? "dates for filing" : "final action";
}

/** One month of USCIS's notice, as /api/uscis-charts answers it. */
export interface UscisChartMonth {
  /** "YYYY-MM". */
  month: string;
  employment: "Final Action Dates" | "Dates for Filing" | null;
  family: "Final Action Dates" | "Dates for Filing" | null;
}

/**
 * Which chart USCIS accepts for this line's I-485: the bulletin's own month when USCIS has named it, else the newest
 * earlier month it has, always with the month in the sentence. Null when neither is held.
 */
export function uscisChartSentence(months: readonly UscisChartMonth[] | null, bulletinMonth: string, category: string): string | null {
  const family = isFamilyLine(category);
  const named = (months ?? [])
    .map((m) => ({ month: m.month, chart: family ? m.family : m.employment }))
    .filter((m) => m.chart !== null && m.month <= bulletinMonth)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  if (!named) return null;
  const chart = named.chart === "Dates for Filing" ? "dates-for-filing" : "final-action";
  const which = `For ${monthYear(named.month)}, USCIS accepts the ${chart} chart for ${family ? "family" : "employment"} I-485 filings.`;
  return named.month === bulletinMonth ? which : `${which} Its notice for ${monthYear(bulletinMonth)} wasn't out when we last read it.`;
}

/** The same sentence for the newest month USCIS has named a chart for, for a line someone just followed. */
export function newestChartSentence(months: readonly UscisChartMonth[] | null, category: string): string | null {
  const family = isFamilyLine(category);
  const named = (months ?? []).filter((m) => (family ? m.family : m.employment) !== null).map((m) => m.month).sort();
  const newest = named[named.length - 1];
  return newest ? uscisChartSentence(months, newest, category) : null;
}
