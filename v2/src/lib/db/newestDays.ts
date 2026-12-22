import "server-only";

import { cache } from "react";

import { summariseDay } from "@/lib/dailyUpdate";
import { getChangeDay } from "@/lib/db/changes";
import { getLcaDayReading } from "@/lib/db/lcaBoard";
import { getPwdTodaySoFar } from "@/lib/db/pwdToday";
import { getDayDecisions, getDecisionDays } from "@/lib/db/uscisDecisions";
import { countOutcomes, type NewestDay } from "@/lib/newestDays";
import { softFail } from "@/lib/softRead";
import { lastWorkdayBefore } from "@/lib/todaySoFar";
import { easternDay } from "@convex/lib/time";

/** Working days looked back over for an H-2 decision: a quiet day is passed by, a longer gap leaves the line out. */
const SEASONAL_LOOKBACK = 4;

/** H-2 and CW-1: a morning's moves are the working day before's decisions, so the newest finished day is before today. */
async function seasonalDay(today: string): Promise<NewestDay | null> {
  let day = lastWorkdayBefore(today);
  for (let i = 0; day && i < SEASONAL_LOOKBACK; i++) {
    const feed = await getChangeDay(day);
    // A day the feed capped would undercount, so it's never shown.
    const whole = feed && (feed.byProgram.seasonal ?? 0) <= feed.changes.filter((c) => c.program === "seasonal").length;
    if (whole) {
      const c = summariseDay(day, feed.changes, "seasonal");
      if (c.certified + c.denied + c.withdrawn > 0) return { day, good: c.certified, bad: c.denied, other: c.withdrawn };
    }
    day = lastWorkdayBefore(day);
  }
  return null;
}

/** LCAs: today's batch arrives through the morning, so the newest finished day is the working day before. */
async function lcaDay(today: string): Promise<NewestDay | null> {
  const before = lastWorkdayBefore(today);
  const shown = before ? await getLcaDayReading(before) : null;
  if (!shown || shown.certified + shown.denied + shown.withdrawn === 0) return null;
  return { day: shown.day, good: shown.certified, bad: shown.denied, other: shown.withdrawn };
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
    lcaDay(today).catch(softFail("newestDays.lca", null)),
    seasonalDay(today).catch(softFail("newestDays.seasonal", null)),
    uscisDay(today).catch(softFail("newestDays.uscis", null)),
  ]);
  return { pwd, lca, seasonal, uscis };
});
