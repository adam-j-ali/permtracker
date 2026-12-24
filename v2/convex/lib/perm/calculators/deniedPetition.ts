/**
 * What can follow a denied petition, or one whose approval USCIS took back, and its last day: an appeal, or a motion to
 * reopen or reconsider.
 *
 * The rules, read on Thursday, December 24 2026 (Cornell's copy of 8 CFR, and USCIS's own forms):
 *  - 8 CFR 103.3(a)(2)(i): "The affected party must submit an appeal on Form I-290B ... within 30 days after service of
 *    the decision." 103.3(a)(1)(iii)(B): the affected party "does not include the beneficiary of a visa petition".
 *    103.3(a)(1)(iii)(A): "the official making the decision shall state the appellate jurisdiction".
 *  - 8 CFR 204.5(n)(2) gives that appeal to a denied EB-1, EB-2, EB-3 or EB-4 petition, 204.6(k) to an EB-5 one, "to the
 *    Administrative Appeals Office".
 *  - 8 CFR 1003.3(a)(2), a denied I-130: the Board's Form EOIR-29, filed "directly with the DHS office ... within 30 days
 *    of the service of the decision", and "not properly filed until it is received".
 *  - 8 CFR 103.5(a)(1)(i), a motion: the same 30 days, on the I-290B (motionDeadline.ts, with the mail's three days and
 *    a weekend's or holiday's next business day).
 *  - A revoked approval (../../laterDecisions.ts petitionRevokedDate), 8 CFR 205.2(d): "The petitioner or self-petitioner
 *    may appeal the decision to revoke the approval within 15 days after the service of notice of the revocation." The
 *    I-290B's instructions say the same of "an immigrant petition under 8 ... CFR 205.2", 18 days when it was mailed, and
 *    30 (33) "for all other cases", a motion among them. 205.1 ends some approvals with no notice of intent, and only a
 *    revocation on notice has that appeal. A worker who has ported to a new job (INA 204(j)) can be an "affected party" to
 *    a revocation, by the same instructions.
 */
import { caseRoadOf, petitionFormOf, type GreenCardFields, type PetitionForm } from "../greenCard";
import { petitionRevokedOn } from "../../laterDecisions";
import { caseTypeOf, type CaseType } from "../workVisa";
import { motionDeadline, type MotionDeadline } from "./motionDeadline";

/** The days to appeal a revoked immigrant petition. */
export const REVOKED_APPEAL_DAYS = 15;

/** `due` and `dueIfMailed` are the appeal's last day, which a motion shares except after a revocation. */
export interface DeniedPetition extends MotionDeadline {
  /** USCIS had approved it and took the approval back: `deniedOn` is that day. */
  revoked: boolean;
  /** A motion's last day. */
  motion: MotionDeadline;
  form: PetitionForm | "I-130";
  /** Who hears the appeal: USCIS's Administrative Appeals Office, or the Board of Immigration Appeals. */
  to: "AAO" | "BIA";
  /** The form the appeal is filed on. */
  on: "I-290B" | "EOIR-29";
  deniedOn: string;
}

export type DeniedPetitionInput = Pick<GreenCardFields, "caseBasis" | "ebCategory"> & {
  caseType?: CaseType | null;
  i130DenialDate?: string | null;
  i130ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  i140ApprovalDate?: string | null;
  petitionRevokedDate?: string | null;
};

/** The case's denied or revoked petition; null when neither stands: an approval has come since, which a reversal ends in. */
export function deniedPetition(c: DeniedPetitionInput): DeniedPetition | null {
  if (caseTypeOf(c) !== "green-card") return null;
  const road = caseRoadOf(c);
  if (road !== "family" && road !== "perm" && road !== "petition") return null;
  const family = road === "family";
  const revokedOn = petitionRevokedOn(c);
  const denied = (family ? c.i130ApprovalDate : c.i140ApprovalDate) ? null : family ? c.i130DenialDate : c.i140DenialDate;
  const deniedOn = revokedOn ?? denied;
  const motion = motionDeadline(deniedOn);
  const appeal = revokedOn ? motionDeadline(revokedOn, REVOKED_APPEAL_DAYS) : motion;
  if (!deniedOn || !motion || !appeal) return null;
  const last = { deniedOn, revoked: revokedOn !== null, motion, ...appeal };
  return family ? { form: "I-130", to: "BIA", on: "EOIR-29", ...last } : { form: petitionFormOf(c), to: "AAO", on: "I-290B", ...last };
}
