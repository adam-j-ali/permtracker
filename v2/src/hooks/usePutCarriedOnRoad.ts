"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { roadShownOf, type OwnRoadCandidate } from "@convex/lib/ownRoad";
import { caseRoadView } from "@convex/lib/road/caseRoadView";
import { CARRIED_PARAM, encodeCarried, forgetCarried, type CarriedDates } from "@/lib/carriedCase";
import { carriedWageDays } from "@/lib/carriedCaseFields";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { pushWithProgress } from "@/lib/navigationProgress";
import { guideHref, WAGE_PAGE } from "@/lib/recruitment/guide";

type RoadCase = OwnRoadCandidate & { _id: Id<"cases">; pwdDeterminationDate?: string };

const NOT_SAVED = "That couldn't be saved just now. Try again in a minute.";
const NO_PERM_STEP = "Your case is of a kind with no PERM step, so these dates have no place on it. Change its category on its page first.";

/** Whether recruitment is still open on this road once the calculator's wage determination is on it. */
const takesRecruitment = (road: object, dates: CarriedDates): boolean =>
  caseRoadView({ ...road, pwdDeterminationDate: dates.pwd } as never).some((s) => s.id === "recruitment" && s.state !== "done");

/**
 * Puts the deadline calculator's dates on the person's own case: the wage determination is saved, never over another day
 * already there, and the recruitment guide opens with the rest beside it, since only the person knows which step each
 * day was. A road past recruitment, or of a kind with none, keeps what it has, and a case of their own is made beside
 * it. `ready` is false until their cases are read; `put` answers with why it couldn't, or null.
 */
export function usePutCarriedOnRoad(): { ready: boolean; put: (dates: CarriedDates) => Promise<string | null> } {
  const cases = useQuery(api.cases.list, {}) as unknown as RoadCase[] | undefined;
  const start = useMutation(api.myRoad.start);
  const update = useMutation(api.cases.update);
  const router = useRouter();
  const put = async (dates: CarriedDates): Promise<string | null> => {
    const road = roadShownOf(cases ?? []);
    const onRoad = road && takesRecruitment(road, dates) ? road : null;
    try {
      const caseId = onRoad?._id ?? (await start(road ? { whose: "own" } : {})).caseId;
      if (!onRoad && caseId === road?._id) return NO_PERM_STEP;
      const determined = onRoad?.pwdDeterminationDate;
      if (!determined) await update({ id: caseId, ...carriedWageDays(dates) });
      forgetCarried();
      // Another determination day already there: the guide opens on it, to settle which is right.
      const at = determined && determined !== dates.pwd ? WAGE_PAGE : "job-order";
      pushWithProgress(router, `${guideHref(caseId, at)}&${CARRIED_PARAM}=${encodeCarried(dates)}`);
      return null;
    } catch (error) {
      return caseWriteErrorMessage(error, NOT_SAVED);
    }
  };
  return { ready: cases !== undefined, put };
}
