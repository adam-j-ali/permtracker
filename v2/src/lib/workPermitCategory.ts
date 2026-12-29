/**
 * Which eligibility category a case's work permit falls under (USCIS's own codes, as its quarterly counts print them),
 * by the road and the step it's on. Null where the case can't say which.
 */
import { isStemOpt } from "@convex/lib/optRoad";
import { workPermitOnAsylum } from "@convex/lib/perm/greenCard";

/** Every category a case can fall under: what /api/step-estimates?view=workpermit sends. */
export const CASE_WORK_PERMIT_CODES = ["C08", "C09", "C19", "A12", "C33", "C03B", "C03C", "C26"] as const;
export type WorkPermitCode = (typeof CASE_WORK_PERMIT_CODES)[number];

/** The steps that are a work permit's own: the fold on the I-485's and the asylum road's step, and each road's step. */
export function workPermitCode(c: Record<string, unknown>, step: string): WorkPermitCode | null {
  if (step === "ead") {
    if (!workPermitOnAsylum(c)) return "C09";
    // Filed while the case waits it's (c)(8); after a decision the category turns on what was decided, which isn't saved.
    const decided = c.asylumDecisionDate;
    return typeof decided === "string" && String(c.eadFilingDate ?? "") > decided ? null : "C08";
  }
  if (step === "tpsWorkPermit") return c.i821ApprovalDate ? "A12" : "C19";
  if (step === "dacaWorkPermit") return "C33";
  if (step === "optDecision") return isStemOpt(c) ? "C03C" : "C03B";
  if (step === "h4Decision") return "C26";
  return null;
}
