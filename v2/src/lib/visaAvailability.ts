/**
 * Whether a case's priority date is current this month, for the road's visa step (convex/lib/road/caseRoadView.ts
 * reads it as `visaCurrent`). The chart that decides it is the one the agency finishing the case goes by:
 *
 * - an adjustment in the US: the chart USCIS takes I-485s by this month (its own notice, src/lib/uscisCharts.ts), read
 *   only when USCIS named it for the bulletin's newest month;
 * - a consular case: the Final Action chart. State's own bulletin says "Numbers are authorized for issuance only for
 *   applicants whose priority date is earlier than the final action date"; its Dates for Filing chart says only when
 *   NVC takes the documents;
 * - a case with no path yet, or a month USCIS hasn't named: the Final Action chart, which both agencies decide by.
 *
 * Pure, so the case page, the home and the tests read one rule. The reading is the line the public bulletin pages
 * read (/api/bulletin-line).
 */
import { bulletinsOf, type BulletinLine } from "@/lib/bulletinLineHistory";
import { bulletinLineOf, casePriorityDate, estimatePriorityDate, greenCardPathOf, type ChartKind, type GreenCardFields } from "@/lib/perm";
import type { UscisChart } from "@/lib/uscisCharts";

/** One line read from /api/bulletin-line: every month it holds, and the chart USCIS names for I-485s this month. */
export interface LineReading {
  line: BulletinLine | null;
  uscisChart: { month: string; chart: UscisChart | null } | null;
}

type CaseFields = Parameters<typeof bulletinLineOf>[0] & Parameters<typeof casePriorityDate>[0] & GreenCardFields;

/** The chart that decides the visa step for a case on `path`, given the bulletin's newest month and USCIS's notice. */
export function visaChartOf(path: "adjustment" | "consular" | undefined, newestMonth: string | null, uscisChart: LineReading["uscisChart"]): ChartKind {
  if (path !== "adjustment") return "finalAction";
  return uscisChart?.chart === "Dates for Filing" && !!newestMonth && uscisChart.month === newestMonth ? "datesForFiling" : "finalAction";
}

/**
 * The priority date against this month's deciding chart: true when current, false when not, null when the case can't
 * be read (no line, no priority date) or the line hasn't come.
 */
export function visaCurrentOf(c: object, reading: LineReading | null): boolean | null {
  const f = c as CaseFields;
  const line = bulletinLineOf(f);
  const pd = casePriorityDate(f);
  if (!line || !pd || !reading?.line) return null;
  const bulletins = bulletinsOf(reading.line);
  const newest = bulletins.length > 0 ? bulletins[bulletins.length - 1]!.bulletinMonth : null;
  const chart = visaChartOf(greenCardPathOf(f), newest, reading.uscisChart);
  const e = estimatePriorityDate({ priorityDate: pd.date, category: line.category, country: line.country, chart, bulletins });
  return e.latest ? e.isCurrent : null;
}

/** The line a case is read in, as /api/bulletin-line's key: "employment|EB2|india". Null when it can't be named. */
export function lineKeyOf(c: object): string | null {
  const line = bulletinLineOf(c as CaseFields);
  return line ? `${line.set}|${line.category}|${line.country}` : null;
}

/**
 * What this month's bulletin means for the case, in one sentence, by the agency that finishes it:
 *
 * - a consular case, in State's frame: its Final Action chart says when a visa can be issued ("Numbers are authorized
 *   for issuance only for applicants whose priority date is earlier than the final action date"), its Dates for Filing
 *   chart when NVC takes the documents ("may assemble and submit required documents to the Department of State's
 *   National Visa Center, following receipt of notification from the National Visa Center"). Never the I-485.
 * - an I-485 already filed: whether USCIS can approve it, which takes a visa number, so the Final Action chart.
 * - an I-485 not yet filed: whether it can be filed now, by the chart USCIS takes filings by this month; null when
 *   USCIS's notice couldn't be read.
 *
 * `month` is the bulletin month in words ("November 2026"); `current` each chart's reading of the priority date.
 */
export function bulletinSentence({
  path,
  i485Filed,
  month,
  current,
  uscisChart,
}: {
  path: "adjustment" | "consular" | undefined;
  i485Filed: boolean;
  month: string;
  current: Record<ChartKind, boolean>;
  uscisChart: UscisChart | null;
}): string | null {
  if (path === "consular") {
    if (current.finalAction) {
      return `For ${month}, your priority date is current on the Final Action chart, the one the State Department issues immigrant visas by, so a visa can be issued for it.`;
    }
    if (current.datesForFiling) {
      return `For ${month}, your priority date is current on the Dates for Filing chart, so you can send NVC your documents once it sends you its instructions. A visa can be issued only once it's current on the Final Action chart too.`;
    }
    return `For ${month}, your priority date isn't current on either chart yet. NVC takes your documents once it's current on the Dates for Filing chart, and a visa can be issued once it's current on the Final Action chart.`;
  }
  if (i485Filed) {
    return current.finalAction
      ? `Your I-485 is filed, and for ${month} your priority date is current on the Final Action chart, the one USCIS approves I-485s by.`
      : `Your I-485 is filed. For ${month}, your priority date isn't current on the Final Action chart, the one USCIS approves I-485s by, so it can't be approved until it is.`;
  }
  if (!uscisChart) return null;
  const on = uscisChart === "Dates for Filing" ? current.datesForFiling : current.finalAction;
  return on
    ? `You can file your I-485 now: for ${month}, USCIS takes filings by the ${uscisChart} chart, and your priority date is current on it.`
    : `Not yet for the I-485: for ${month}, USCIS takes filings by the ${uscisChart} chart, and your priority date isn't current on it.`;
}

/** The case with its reading on it for the road (`visaCurrent`), or the case as it was when there's nothing to say. */
export function withVisaCurrent<T extends object>(c: T, reading: LineReading | null): T {
  const v = visaCurrentOf(c, reading);
  return v === null ? c : { ...c, visaCurrent: v };
}
