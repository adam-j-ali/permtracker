/**
 * The visa bulletin's employment chart, as the State Department prints it, from the newest bulletin the archive holds.
 *
 * The homepage road shows each stop's real paperwork. For the bulletin that used to be a capture of State's page,
 * and a capture goes stale the day the next bulletin comes out: it was replaced by hand each month, and twice it sat a
 * month behind. State's pages now refuse scripts (adoption.state.gov forwards to travel.state.gov since Nov 2 2026),
 * so no job can capture them. The chart is drawn instead, from the cells the bulletin read stores each month, with
 * State's own row and column names in State's order, so the picture changes the day the archive does.
 *
 * Only what the archive holds is printed: a row a month doesn't store is left out, and a country State printed
 * nothing for stays empty.
 */
import { ISO_MONTH_RE } from "@convex/lib/months";
import { formatMonth } from "@/lib/dolFormat";

/** State's column heads, left to right, with the archive's key for each. */
const COLUMNS = [
  ["worldwide", "All Chargeability Areas Except Those Listed"],
  ["china", "CHINA-mainland born"],
  ["india", "INDIA"],
  ["mexico", "MEXICO"],
  ["philippines", "PHILIPPINES"],
] as const;

/** State's row names, top to bottom, with the archive's key for each. */
const ROWS = [
  ["EB1", "1st"],
  ["EB2", "2nd"],
  ["EB3", "3rd"],
  ["EW3", "Other Workers"],
  ["EB4", "4th"],
  ["CRW", "Certain Religious Workers"],
  ["EB5", "5th Unreserved (including C5, T5, I5, R5, NU, RU)"],
  ["EB5R", "5th Set Aside: Rural (20%, including NR, RR)"],
  ["EB5HU", "5th Set Aside: High Unemployment (10%, including NH, RH)"],
  ["EB5I", "5th Set Aside: Infrastructure (2%, including RI)"],
] as const;

/** The picture's size as laid out (it's drawn at twice this): tall enough for the whole chart, whose top the road shows. */
export const ROAD_BULLETIN_LAYOUT = { width: 560, height: 660 };

/** State's own lines above the chart, word for word (a federal work, 17 U.S.C. 105). */
export const ROAD_BULLETIN_HEADING = "A. FINAL ACTION DATES FOR EMPLOYMENT-BASED PREFERENCE CASES";
export const ROAD_BULLETIN_NOTE =
  'On the chart below, the listing of a date for any class indicates that the class is oversubscribed (see paragraph 1); ' +
  '"C" means current, i.e., numbers are authorized for issuance to all qualified applicants; and "U" means ' +
  "unauthorized, i.e., numbers are not authorized for issuance. (NOTE: Numbers are authorized for issuance only for " +
  "applicants whose priority date is earlier than the final action date listed below.)";

export interface RoadBulletinSheet {
  /** The bulletin month, `YYYY-MM`. */
  month: string;
  /** State's title for the bulletin, "Visa Bulletin For December 2026". */
  title: string;
  columns: string[];
  rows: Array<{ label: string; cells: string[] }>;
}

/**
 * The chart for one bulletin month. Throws on a month that isn't one, or a bulletin missing any of the first three
 * categories: the picture's route then keeps its last good render rather than drawing a broken chart.
 */
export function roadBulletinSheet(month: string, finalAction: Record<string, Record<string, string> | undefined>): RoadBulletinSheet {
  const name = ISO_MONTH_RE.test(month) ? formatMonth(month) : null;
  if (!name) throw new Error(`[roadBulletin] not a bulletin month: ${month}`);
  if (!finalAction.EB1 || !finalAction.EB2 || !finalAction.EB3) {
    throw new Error(`[roadBulletin] the ${month} bulletin lacks one of the first three categories`);
  }
  const rows = ROWS.flatMap(([key, label]) => {
    const row = finalAction[key];
    return row ? [{ label, cells: COLUMNS.map(([country]) => row[country] || "") }] : [];
  });
  return { month, title: `Visa Bulletin For ${name}`, columns: COLUMNS.map(([, head]) => head), rows };
}
