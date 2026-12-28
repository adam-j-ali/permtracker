/** A date calculation for /v1/dates and calculate_date, with the records the one that needs them reads first. */
import "server-only";

import { easternDay } from "@convex/lib/time";
import { getFamilyBulletinSeries, getVisaBulletinSeries } from "@/lib/db/publicData";
import { softFail } from "@/lib/softRead";

import { calculateDates, needsBulletins, type DateAsk } from "./dateCalculations";
import type { ReadResult } from "./reads";

export async function readDateCalculation(calculation: string, get: DateAsk): Promise<ReadResult<Record<string, unknown>>> {
  if (!needsBulletins(calculation)) return calculateDates(calculation, get);
  try {
    const [employment, family] = await Promise.all([getVisaBulletinSeries(), getFamilyBulletinSeries()]);
    return calculateDates(calculation, get, easternDay(), { employment, family });
  } catch (err) {
    return softFail("api.readDateCalculation", { ok: false as const, status: 503 as const, code: "unavailable", message: "The bulletin archive couldn't be read just now. Try again shortly." })(err);
  }
}
