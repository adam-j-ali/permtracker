/**
 * One visa bulletin line with the chart USCIS accepts for an I-485, as /api/bulletin-line answers it, read once for the
 * route and for a case page's first read of it. `line` is null when the archive holds no such category (`held` names
 * those it does); a failed archive read throws, never an empty line.
 */
import "server-only";

import { categoriesIn } from "@/lib/db/bulletin";
import { getFamilyBulletinSeries, getVisaBulletinSeries } from "@/lib/db/publicData";
import { lineOf, type LineChartSet } from "@/lib/bulletinLineHistory";
import type { CountryKey } from "@/lib/perm";
import { getUscisChartMonths } from "@/lib/uscisChartsFetch";
import type { LineReading } from "@/lib/visaAvailability";

export async function readBulletinLine(set: LineChartSet, category: string, country: CountryKey) {
  const series = set === "family" ? await getFamilyBulletinSeries() : await getVisaBulletinSeries();
  const held = categoriesIn(series);
  if (!held.includes(category)) return { held, line: null, uscisChart: null, uscisCharts: null };
  // The chart USCIS accepts for an I-485 this month, from its own notice (never fatal: null when it can't be read).
  const months = await getUscisChartMonths();
  const uscisCharts = months?.map((m) => ({ month: m.month, chart: set === "family" ? m.family : m.employment })) ?? null;
  // `uscisChart` is the newest month alone, for a tab opened before every month was sent.
  return { held, line: lineOf(set, category, country, series), uscisChart: uscisCharts?.[0] ?? null, uscisCharts };
}

/** That line for a reader who knows it's one the bulletin has: the reading, or null when the archive holds no such line. */
export async function lineReading(set: LineChartSet, category: string, country: CountryKey): Promise<LineReading | null> {
  const { held: _held, ...reading } = await readBulletinLine(set, category, country);
  return reading.line ? reading : null;
}
