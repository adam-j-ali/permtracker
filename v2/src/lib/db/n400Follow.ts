import "server-only";

import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { formFollow, type MonthFollowChoice } from "@/lib/monthFollow";
import { softFail } from "@/lib/softRead";

import { getSampleMonths } from "./uscisSample";

/**
 * The filing month follow for the N-400 estimate: the months USCIS hasn't reached, by the whole country's sample, or null
 * while the follow is closed or the figures can't be read. A week, as the office pages are cached.
 */
export async function getN400Follow(): Promise<MonthFollowChoice | null> {
  const [open, sample] = await Promise.all([
    queryStatic(api.monthAlerts.isOpen, {}, 604800).catch(softFail("n400.followOpen", false)),
    getSampleMonths().catch(softFail("n400.sample", null)),
  ]);
  return open && sample ? formFollow(sample, "N-400") : null;
}
