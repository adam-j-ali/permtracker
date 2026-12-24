import "server-only";

import { cache } from "react";

import { getLcaNewestReads } from "@/lib/db/lcaBoard";
import { getPwdTodaySoFar } from "@/lib/db/pwdToday";
import { getSeasonalNewestReads } from "@/lib/db/seasonalBoard";
import { getDayDecisions, getDecisionDays } from "@/lib/db/uscisDecisions";
import { lcaDays, lcaReadAt, lcaToday } from "@/lib/lcaBoard";
import { countOutcomes, type NewestDay } from "@/lib/newestDays";
import { h2aShortFrom, seasonalDayOf, seasonalDays, seasonalReading } from "@/lib/seasonalBoard";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

/** H-2 and CW-1, by the seasonal board's own rules: H-2A applications are left out while our check runs short of them. */
async function seasonalDay(): Promise<NewestDay | null> {
  const reads = await getSeasonalNewestReads();
  const short = h2aShortFrom(reads.filed);
  const readDay = reads.asOf === null ? null : seasonalDayOf(reads.asOf);
  const days = seasonalDays(reads.moves, "all", readDay, short ? [{ code: "H-300", from: short }] : []);
  const { last } = seasonalReading(days, reads.asOf, reads.now);
  if (!last || last.total === 0) return null;
  return { day: last.date, good: last.certified + last.wage, bad: last.denied, other: last.withdrawn + last.other };
}

/** LCAs, by the LCA board's own rules. Today's batch arrives through the morning, so the finished day is the one before. */
async function lcaDay(): Promise<NewestDay | null> {
  const reads = await getLcaNewestReads();
  const asOf = lcaReadAt(reads.asOf, reads.moves);
  const { last } = lcaToday(lcaDays(reads.moves, asOf === null ? null : easternDay(asOf)), asOf, reads.now);
  if (!last || last.total === 0) return null;
  return { day: last.date, good: last.certified, bad: last.denied, other: last.total - last.certified - last.denied };
}

/** USCIS's decisions as our sample saw them. The sample loads overnight, so today's is never whole. */
async function uscisDay(today: string): Promise<NewestDay | null> {
  const day = (await getDecisionDays()).find((d) => d < today);
  if (!day) return null;
  const counts = countOutcomes(await getDayDecisions(day));
  return counts.good + counts.bad + counts.other > 0 ? { day, ...counts } : null;
}

async function pwdDay(): Promise<NewestDay | null> {
  const { last } = await getPwdTodaySoFar();
  return last && last.counts.decided > 0
    ? { day: last.day, good: last.counts.issued, bad: 0, other: last.counts.withdrawn + last.counts.other }
    : null;
}

export interface NewestDays {
  pwd: NewestDay | null;
  lca: NewestDay | null;
  seasonal: NewestDay | null;
  uscis: NewestDay | null;
}

/** The newest finished day of each agency line beside PERM's. A read that fails leaves its own tile out. */
export const getNewestDays = cache(async (today: string = easternDay()): Promise<NewestDays> => {
  const [pwd, lca, seasonal, uscis] = await Promise.all([
    pwdDay().catch(softFail("newestDays.pwd", null)),
    lcaDay().catch(softFail("newestDays.lca", null)),
    seasonalDay().catch(softFail("newestDays.seasonal", null)),
    uscisDay(today).catch(softFail("newestDays.uscis", null)),
  ]);
  return { pwd, lca, seasonal, uscis };
});
