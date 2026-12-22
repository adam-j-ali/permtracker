/**
 * When DOL is likely to answer one wage request, as its own page and /v1/estimate both say it: the one place that
 * decides whether a request gets a date at all, and hands `estimatePwdDetermination` its inputs.
 *
 * The day rule is for a PERM job's request still in process: DOL works the other visas' requests in lines of their own,
 * and a request it's asked about has left the line. The month table's counts are PERM's too.
 */
import { estimatePwdDetermination, type PwdDetermination } from "@/lib/perm";
import type { PwdEstimatorData } from "@/lib/db/estimate";
import type { PwdDayData } from "@/lib/pwdDay";

export interface PwdRequest {
  caseNumber: string;
  status: string;
  filingDate: string | null;
  visaType: string | null;
}

/** An H-1B, H-1B1 or E-3 job's request: P-200 to P-203, whether or not DOL's record carries its visa word. */
export const isH1bWageRequest = (caseNumber: string): boolean => /^P-20[0-3]-/.test(caseNumber);

/** A request DOL works outside PERM's line, by its number or its visa word. */
export const isOtherVisaRequest = (r: Pick<PwdRequest, "caseNumber" | "visaType">): boolean =>
  isH1bWageRequest(r.caseNumber) || (r.visaType !== null && r.visaType.toUpperCase() !== "PERM");

export function pwdCaseDetermination(
  r: PwdRequest,
  inputs: { est: PwdEstimatorData | null; dayData: PwdDayData | null; today: string },
): PwdDetermination | null {
  if (!r.filingDate) return null;
  const { est, dayData, today } = inputs;
  return estimatePwdDetermination({
    filingDate: r.filingDate.slice(0, 10),
    today,
    day:
      !isOtherVisaRequest(r) && dayData && r.status.trim().toUpperCase() === "IN PROCESS"
        ? { queue: dayData.queue, measuredRange: dayData.measuredRange }
        : null,
    table:
      est && est.asOf
        ? { frontierMonth: est.frontier?.oewsMonth ?? null, backlog: est.backlog, asOf: est.asOf, clearancePerMonth: est.clearancePerMonth }
        : null,
  });
}
