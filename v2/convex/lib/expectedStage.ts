/**
 * How near a case is to its likely day, in the three words every page, email and chat answer uses: "Expected soon",
 * "Could come any day now", "Later than expected". Null most of the time: a case far from its day, a decided one and a
 * window nobody has tested near its day get no word.
 *
 * MEASURED, Sep 26 to Dec 26 2026, on the estimates we recorded each day against what DOL then did, a case still
 * waiting counted as a miss. The bar is 3 in 4.
 * - Any day now: decided within 14 days. PERM in line with its window opening by tomorrow, 85% of 158; a wage request
 *   the same, 90% of 115.
 * - Expected soon: decided within 30 days. PERM opening in 2 to 21 days, 89% of 533, and 81% of the 146 opening in 15
 *   to 21; at 22 to 30 days it falls to 32%. A wage request, 94% of 157, falling to 57% past the same day.
 * - A case DOL's line has passed isn't "any day now", though its range always opens tomorrow: 49% of 866 PERM cases and
 *   48% of 333 wage requests came within 14 days. It's later than expected.
 *
 * `opens` is what earns the first two words. The estimates that were tested carry it; USCIS's posted times (the day 8 in
 * 10 are decided by), people's reports (11% to 47% decided in the month after the window opens), the Visa Bulletin and
 * the National Visa Center's dates don't, and get only "Later than expected" once their last day is behind the reader.
 */
import { MAX_BAND_DAYS } from "./perm/calculators/decisionPace";
import { daysBetween } from "./time";

export type ExpectedStage = "soon" | "any-day" | "late";

/** A window opening within this many days is "Expected soon": the last distance that held. */
export const SOON_DAYS = 21;
/** A window opening by tomorrow is "any day now": an estimate of DOL's never opens today, since a day must pass to see it. */
const OPEN_BY_DAYS = 1;

/** With this many cases or fewer ahead once DOL has moved past a PERM's filing month, DOL has passed the case itself. */
export const PERM_PASSED_AHEAD = 2_000;
/** With this many wage requests or fewer ahead, DOL has passed the request: 71% of the 51-to-200 group came in 14 days, 82% of the next. */
export const PWD_PASSED_AHEAD = 200;

/** A likely window as the stage reads it; days are "YYYY-MM-DD". */
export interface ExpectedWindow {
  /** Its last likely day. */
  to: string;
  /** Its first likely day, only on an estimate tested near its day. */
  opens?: string | null;
  /** DOL's line has passed this case. */
  passed?: boolean;
}

/** A PERM's dated estimate (src/lib/caseEstimate.ts) as the stage reads it. */
export const permExpected = (e: { estimatedDate: string; latestDate?: string | null; opens?: string | null; passed?: boolean }): ExpectedWindow => ({
  to: e.latestDate || e.estimatedDate,
  opens: e.opens,
  passed: e.passed,
});

/** A wage request's (convex/lib/perm/calculators/pwdQueue.ts): it was tested from its range's first day to its likely day. */
export const pwdExpected = (e: { date: string; earliest?: string; passed?: boolean }): ExpectedWindow => ({ to: e.date, opens: e.earliest, passed: e.passed });

export function expectedStage(w: ExpectedWindow | null | undefined, today: string): ExpectedStage | null {
  if (!w) return null;
  if (w.passed || w.to < today) return "late";
  if (!w.opens || daysBetween(w.opens, w.to) > MAX_BAND_DAYS) return null;
  const opensIn = daysBetween(today, w.opens);
  if (opensIn <= OPEN_BY_DAYS) return "any-day";
  return opensIn <= SOON_DAYS ? "soon" : null;
}

/** The words, the same everywhere. */
export const STAGE_WORDS: Record<ExpectedStage, string> = {
  soon: "Expected soon",
  "any-day": "Could come any day now",
  late: "Later than expected",
};

/** What a likely day opens with: a case DOL's line has passed is late, and the day ahead of it is a new one, so it says "now". */
export const likelyLead = (w: Pick<ExpectedWindow, "passed">): string => (w.passed ? "Now likely" : "Likely");

/**
 * What stands beside the words: how far off the first likely day is, how long ago the last one was, or, with a day still
 * ahead, what makes the case late.
 */
export function stageDetail(w: ExpectedWindow, today: string): string | null {
  const stage = expectedStage(w, today);
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  if (stage === "soon") return `First likely day in ${days(daysBetween(today, w.opens!))}`;
  if (stage === "late" && w.to < today) return `${days(daysBetween(w.to, today))} past the last likely day`;
  return stage === "late" ? "DOL is already deciding cases filed later" : null;
}

/** A sentence with its stage said first, for an email, a chat or a line with no sign beside it. */
export const withStage = (stage: ExpectedStage | null, line: string): string => (stage ? `${STAGE_WORDS[stage]}. ${line}` : line);
