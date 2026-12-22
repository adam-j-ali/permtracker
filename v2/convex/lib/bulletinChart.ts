/**
 * The newest visa bulletin's Final Action cells for every line an alert can follow: the employment chart and the
 * family-sponsored one, read together. The email, browser and Telegram sweeps all read it here, so a line moves for
 * all three on the same read.
 */

import { one } from "./publicMirror";

/** Category, then country, then the cell as State prints it ("01APR25", "C" or "U"). */
export type BulletinCells = Record<string, Record<string, string>>;

export interface LatestBulletin {
  /** "YYYY-MM". */
  month: string;
  finalAction: BulletinCells;
}

/**
 * The newest bulletin, or null before any is held. A bulletin whose family chart isn't in yet has no family rows, so
 * a family line waits for them and is never told it moved. A cell that can't be read throws, for the sweep to record.
 */
export async function latestFinalAction(): Promise<LatestBulletin | null> {
  const row = await one(
    "SELECT bulletin_month, final_action, family_final_action FROM visa_bulletins ORDER BY bulletin_month DESC LIMIT 1",
  );
  if (!row) return null;
  const employment = JSON.parse(String(row.final_action)) as BulletinCells;
  const family = row.family_final_action ? (JSON.parse(String(row.family_final_action)) as BulletinCells) : {};
  return { month: String(row.bulletin_month), finalAction: { ...family, ...employment } };
}
