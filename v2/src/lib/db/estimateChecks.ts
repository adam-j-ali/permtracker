import "server-only";

import { cache } from "react";

import { passedRangeOf, printedRangeCheck } from "@/lib/rangeCoverage";
import { estimateChecks, type CheckRow } from "@/lib/scorecard/checks";
import { getBulletinCheck } from "./bulletinCheck";
import { getNextStartGrade } from "./monthStarts";
import { getEstimatorBacktest } from "./predictions";
import { getPwdDayData } from "./pwdDayQueue";
import { getSeasonalCheck } from "./seasonalTiming";
import { softFail } from "@/lib/softRead";

/**
 * Every check the site runs on its own estimates, read once a render (src/lib/scorecard/checks.ts builds the rows).
 * A check that can't be read is left out, so one missing doc costs its own row and nothing else.
 */
export const getEstimateChecks = cache(async (): Promise<CheckRow[]> => {
  const [perm, pwd, bulletin, seasonal, monthStart] = await Promise.all([
    getEstimatorBacktest().catch(softFail("estimateChecks.getEstimatorBacktest", null)),
    getPwdDayData().catch(softFail("estimateChecks.getPwdDayData", null)),
    getBulletinCheck().catch(softFail("estimateChecks.getBulletinCheck", null)),
    getSeasonalCheck().catch(softFail("estimateChecks.getSeasonalCheck", null)),
    getNextStartGrade().catch(softFail("estimateChecks.getNextStartGrade", null)),
  ]);
  return estimateChecks({
    perm,
    range: printedRangeCheck(perm),
    passedRange: passedRangeOf(perm?.passedRange),
    pwd: pwd?.tested ?? null,
    // A year past the cutoff: the distance the green card line tool quotes too.
    bulletin: bulletin?.[365] ?? null,
    seasonal,
    monthStart,
  });
});
