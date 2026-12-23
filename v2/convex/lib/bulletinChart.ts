/**
 * The newest visa bulletin's cells, both charts, for every line an alert can follow: the employment chart and the
 * family-sponsored one, read together. The email, browser and Telegram sweeps all read it here, so a line moves for
 * all three on the same read.
 */

import { cutoffInWords } from "./alertChangeWords";
import { FILING_CHART, type AlertChart } from "./bulletinChartWords";
import { monthYear } from "./months";
import { one } from "./publicMirror";

/** Category, then country, then the cell as State prints it ("01APR25", "C" or "U"). */
export type BulletinCells = Record<string, Record<string, string>>;

export interface LatestBulletin {
  /** "YYYY-MM". */
  month: string;
  finalAction: BulletinCells;
  datesForFiling: BulletinCells;
}

/** The cells of the chart an alert follows. */
export function chartCells(b: LatestBulletin, chart: AlertChart | undefined): BulletinCells {
  return chart === FILING_CHART ? b.datesForFiling : b.finalAction;
}

/**
 * A line's two dates in the newest bulletin, for a line someone just followed: the final action date, then the date for
 * filing, each named. A chart that doesn't hold the line is left out, and null when neither does.
 */
export function bulletinDatesLine(b: LatestBulletin | null, category: string, country: string): string | null {
  const dates = [
    ["Final action date", b?.finalAction[category]?.[country]],
    ["Date for filing", b?.datesForFiling[category]?.[country]],
  ].flatMap(([name, cell]) => (cell ? [`${name}: ${cutoffInWords(cell)}`] : []));
  return b && dates.length > 0 ? [`In the ${monthYear(b.month)} visa bulletin:`, ...dates].join("\n") : null;
}

/**
 * The newest bulletin, or null before any is held. A bulletin whose family chart isn't in yet has no family rows, so
 * a family line waits for them and is never told it moved. A cell that can't be read throws, for the sweep to record.
 */
export async function latestFinalAction(): Promise<LatestBulletin | null> {
  const row = await one(
    "SELECT bulletin_month, final_action, family_final_action, dates_for_filing, family_dates_for_filing FROM visa_bulletins ORDER BY bulletin_month DESC LIMIT 1",
  );
  if (!row) return null;
  const cells = (value: unknown): BulletinCells => (value ? (JSON.parse(String(value)) as BulletinCells) : {});
  return {
    month: String(row.bulletin_month),
    finalAction: { ...cells(row.family_final_action), ...(JSON.parse(String(row.final_action)) as BulletinCells) },
    datesForFiling: { ...cells(row.family_dates_for_filing), ...cells(row.dates_for_filing) },
  };
}
