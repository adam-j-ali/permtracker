import "server-only";

import { format, subDays } from "date-fns";

import type { HomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { getAppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { getFamilyLinePace } from "@/lib/db/bulletin";
import { getBulletinCheck } from "@/lib/db/bulletinCheck";
import { getEmployerStages } from "@/lib/db/employerStages";
import { getPlanReading } from "@/lib/db/planFigures";
import { employerMoves } from "@/lib/employerStages";
import { softFail } from "@/lib/softRead";

/**
 * What "Your green card" dates a person's road with, none of it about the account: the case page's estimate corpus, the
 * planner's figures, the bulletin backtest and the family charts' pace. A read that fails is null, and the home says
 * that part couldn't be read. Read by the dashboard and by the assistant (src/lib/greenCard/homeForChat.ts), so both
 * date a road alike.
 */
export async function readHomeFigures(): Promise<HomeFigures> {
  const [corpus, reading, check, stages, family] = await Promise.all([
    getAppCaseCorpus().catch(softFail("homeFigures.getAppCaseCorpus", null)),
    getPlanReading().catch(softFail("homeFigures.getPlanReading", null)),
    getBulletinCheck().catch(softFail("homeFigures.getBulletinCheck", null)),
    getEmployerStages().catch(softFail("homeFigures.getEmployerStages", null)),
    getFamilyLinePace().catch(softFail("homeFigures.getFamilyLinePace", null)),
  ]);
  const plan = reading ? { figures: reading.figures, asOf: reading.asOf ?? null, check, family, standing: reading.standing } : null;
  // The last 8 days' employer moves only (the home shows this week's): page weight, every account the same.
  const since = format(subDays(new Date(), 8), "yyyy-MM-dd");
  return { corpus, plan, employerMoves: stages ? employerMoves(stages).filter((m) => m.date >= since) : null };
}
