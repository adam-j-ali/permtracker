/**
 * Whether a visa number is available for a case this month, for the road's visa step (convex/lib/road/caseRoadView.ts
 * reads it as `visaCurrent`): its priority date against the Final Action chart, on every path. State's own bulletin
 * says "Numbers are authorized for issuance only for applicants whose priority date is earlier than the final action
 * date", and USCIS approves an I-485 only with a number. The Dates for Filing chart says only when an I-485 may go in
 * or NVC takes documents (bulletinSentence below says that), so a filed I-485 never ticks the step on its own: many
 * filers wait years after filing for the Final Action chart to reach them.
 *
 * Pure, so the case page, the home and the tests read one rule. The reading is the line the public bulletin pages
 * read (/api/bulletin-line). The emails, which can't call that route, read the same chart from the database
 * (convex/lib/road/visaFinalAction.ts).
 */
import { bulletinsOf, type BulletinLine } from "@/lib/bulletinLineHistory";
import { bulletinLineOf, casePriorityDate, estimatePriorityDate, type BulletinMonth, type ChartKind, type CountryKey, type GreenCardFields } from "@/lib/perm";
import { filingVerdict } from "@/lib/placeInLine";
import type { UscisChart } from "@/lib/uscisCharts";
import type { FinalActionReading } from "@/lib/greenCard/pictures";
import { longDate, monthYear } from "@convex/lib/months";
import { hasBulletinPlace } from "@convex/lib/road/visaFinalAction";

/** One line read from /api/bulletin-line: every month it holds, and the chart USCIS names for I-485s in each month. */
export interface LineReading {
  line: BulletinLine | null;
  /** The newest month alone; `uscisCharts` holds every month USCIS's notice names. */
  uscisChart: ChartMonth | null;
  uscisCharts?: readonly ChartMonth[] | null;
}

/** Every month's chart a reading holds, or null when USCIS's notice couldn't be read. */
export const chartsOf = (r: LineReading): readonly ChartMonth[] | null => r.uscisCharts ?? (r.uscisChart ? [r.uscisChart] : null);

type CaseFields = Parameters<typeof bulletinLineOf>[0] & Parameters<typeof casePriorityDate>[0] & GreenCardFields;


/**
 * The priority date against this month's Final Action chart: the date, the chart's newest cutoff, the bulletin it's
 * from and whether the date is current. Null when the case can't be read (no line, no priority date), the line hasn't
 * come, or the chart prints nothing for it.
 */
export function finalActionOf(c: object, reading: LineReading | null): FinalActionReading | null {
  const f = c as CaseFields;
  const line = bulletinLineOf(f);
  const pd = casePriorityDate(f);
  if (!line || !pd || !reading?.line) return null;
  const bulletins = bulletinsOf(reading.line);
  const e = estimatePriorityDate({ priorityDate: pd.date, category: line.category, country: line.country, chart: "finalAction", bulletins });
  // Every month the line holds, for the gap's history under the bar (src/lib/greenCard/pictures.ts gapHistory), which
  // shows the last two years until the reader picks another span.
  const history = reading.line.months.map((m) => ({ month: m.month, cell: m.finalAction }));
  return e.latest ? { priorityDate: pd.date, latest: e.latest, bulletinMonth: e.asOfBulletin, isCurrent: e.isCurrent, history } : null;
}

/**
 * The priority date against this month's deciding chart: true when current, false when not, null when the case can't
 * be read (no line, no priority date) or the line hasn't come.
 */
export function visaCurrentOf(c: object, reading: LineReading | null): boolean | null {
  return finalActionOf(c, reading)?.isCurrent ?? null;
}

/** Where the server's first read of a line's bulletin sits among the first reads (lib/firstReadKey.ts). */
export const lineReadKey = (line: string): string => `bulletin-line:${line}`;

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
 * - an I-485 not yet filed: null, since that turns on the chart and the month USCIS names (i485FilingSentence).
 *
 * `month` is the bulletin month in words ("November 2026"); `current` each chart's reading of the priority date.
 */
export function bulletinSentence({
  path,
  i485Filed,
  month,
  current,
}: {
  path: "adjustment" | "consular" | undefined;
  i485Filed: boolean;
  month: string;
  current: Record<ChartKind, boolean>;
}): string | null {
  if (path === "consular") {
    if (current.finalAction) {
      return `For ${month}, your priority date is current on the Final Action chart. A visa is ready for issuance, subject to your assigned post's scheduling times and your eligibility.`;
    }
    if (current.datesForFiling) {
      return `For ${month}, your priority date is current on the Dates for Filing chart, so your case is ready for the National Visa Center (NVC): NVC issues its welcome letter and begins accepting your visa application. A visa can be issued once your priority date is current on the Final Action chart too.`;
    }
    return `For ${month}, your priority date isn't current on either chart yet. NVC takes your documents once it's current on the Dates for Filing chart, and a visa can be issued once it's current on the Final Action chart.`;
  }
  if (i485Filed) {
    return current.finalAction
      ? `Your I-485 is filed, and for ${month} your priority date is current on the Final Action chart, the one USCIS approves I-485s by.`
      : `Your I-485 is filed. For ${month}, your priority date isn't current on the Final Action chart, the one USCIS approves I-485s by, so it can't be approved until it is.`;
  }
  return null;
}

/** One month of USCIS's notice, and the chart it takes this kind of filing by. */
export interface ChartMonth {
  month: string;
  chart: UscisChart | null;
}

interface FilingAsk {
  bulletins: readonly BulletinMonth[];
  charts: readonly ChartMonth[] | null;
  category: string;
  country: CountryKey;
  priorityDate: string;
  today: string;
}

/** Each month from this one on, read against its own bulletin and the chart USCIS named for that month, in order. */
const filingMonths = ({ bulletins, charts, category, country, priorityDate, today }: FilingAsk) =>
  (charts ?? [])
    .filter((c) => c.month >= today.slice(0, 7))
    .sort((a, b) => a.month.localeCompare(b.month))
    .flatMap((c) => filingVerdict(bulletins, c.month, c.chart, category, country, priorityDate) ?? []);

/** The day an I-485 for this priority date can go in: today, the 1st of a month to come, or null when none is open. */
export function i485OpensOn(ask: FilingAsk): string | null {
  const open = filingMonths(ask).find((v) => v.can);
  return !open ? null : open.month === ask.today.slice(0, 7) ? ask.today : `${open.month}-01`;
}

/**
 * Whether an I-485 not yet filed can be, each month read against its own bulletin and the chart USCIS named for that
 * month. State prints the next month's bulletin weeks early, so the newest cutoffs are never set against this month's
 * chart, and a month that hasn't begun is said as the day filing opens. Null when USCIS's notice couldn't be read.
 */
export function i485FilingSentence({
  pathPicked = true,
  ...ask
}: FilingAsk & {
  /** False while the case hasn't said US or consulate: only someone in the United States can file an I-485. */
  pathPicked?: boolean;
}): string | null {
  const { bulletins, today } = ask;
  const thisMonth = today.slice(0, 7);
  const verdicts = filingMonths(ask);
  const last = verdicts.at(-1);
  if (!last) return null;
  const open = verdicts.find((v) => v.can);
  if (open) {
    const when = open.month === thisMonth ? "now" : `from ${longDate(`${open.month}-01`)}`;
    return `${pathPicked ? "You" : "If you're in the United States, you"} can file your I-485 ${when}: for ${monthYear(open.month)}, USCIS accepts filings by the ${open.chart} chart, and your priority date is current on it.`;
  }
  const newest = bulletins.map((b) => b.bulletinMonth).sort().at(-1);
  const unnamed = newest && newest > last.month ? ` USCIS hasn't named its chart for ${monthYear(newest)} yet.` : "";
  return `Not yet for the I-485: for ${monthYear(last.month)}, USCIS accepts filings by the ${last.chart} chart, and your priority date isn't current on it.${unnamed}`;
}

/**
 * The case with its reading on it: `visaCurrent` for the road, `visaFinalAction` (the date against the cutoff) for the
 * home's place-in-line bar, and `i485OpensOn` (the day an I-485 can go in, by the chart USCIS named) for what to do now.
 * A case the bulletin has a cutoff for and that couldn't be read carries `visaUnread`; one with no line or no priority
 * date is left as it was.
 */
export function withVisaCurrent<T extends object>(c: T, reading: LineReading | null, today: string): T {
  const f = finalActionOf(c, reading);
  const line = bulletinLineOf(c as CaseFields);
  if (f === null || !line || !reading?.line) return hasBulletinPlace(c) ? { ...c, visaUnread: true } : c;
  const opens = i485OpensOn({ bulletins: bulletinsOf(reading.line), charts: chartsOf(reading), category: line.category, country: line.country, priorityDate: f.priorityDate, today });
  return { ...c, visaCurrent: f.isCurrent, visaFinalAction: f, i485OpensOn: opens };
}
