/**
 * The newest bulletin's Final Action chart, read once per run by the actions that send roads (the Monday email, the
 * day-7 and check-in notes, Telegram's /mine) and passed, as its JSON, to the queries that build them
 * (visaFinalAction.ts). A read that fails leaves every visa step open, never ticked.
 */

import { v } from "convex/values";

import { one } from "../publicMirror";
import type { FinalActionChart } from "./visaFinalAction";

/** The chart as a query argument: visa_bulletins.final_action's JSON, as stored (category, country, cell). */
export const finalActionValidator = v.string();

/** The chart's JSON, or null when it can't be read. */
export async function readFinalActionJson(): Promise<string | null> {
  try {
    const row = await one("SELECT final_action FROM visa_bulletins ORDER BY bulletin_month DESC LIMIT 1");
    return row && row.final_action ? String(row.final_action) : null;
  } catch (error) {
    console.warn("Final Action chart unreadable; visa steps stay open", error instanceof Error ? error.message : String(error));
    return null;
  }
}

/** The chart from its JSON, or null for none or a broken one. */
export function parseFinalActionChart(json: string | null | undefined): FinalActionChart | null {
  if (!json) return null;
  try {
    const chart = JSON.parse(json) as unknown;
    return chart && typeof chart === "object" ? (chart as FinalActionChart) : null;
  } catch {
    return null;
  }
}
