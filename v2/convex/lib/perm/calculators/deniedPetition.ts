/**
 * What can follow a denied petition, and its last day: an appeal, or a motion to reopen or reconsider.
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
 *  - The I-290B's instructions (edition 05/31/24): an appeal of a decision to REVOKE an approved petition has 15 days (18
 *    by mail), and "for all other cases ... 30 calendar days (or within 33 calendar days if we mailed the decision)". A
 *    case here holds a denial's day, never a revocation's, so the note says the shorter count in words.
 */
import { caseRoadOf, petitionFormOf, type GreenCardFields, type PetitionForm } from "../greenCard";
import { caseTypeOf, type CaseType } from "../workVisa";
import { motionDeadline, type MotionDeadline } from "./motionDeadline";

export interface DeniedPetition extends MotionDeadline {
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
};

/** The case's denied petition; null when none is denied, or an approval has come since, which a reversal ends in. */
export function deniedPetition(c: DeniedPetitionInput): DeniedPetition | null {
  if (caseTypeOf(c) !== "green-card") return null;
  const road = caseRoadOf(c);
  if (road !== "family" && road !== "perm" && road !== "petition") return null;
  const family = road === "family";
  const deniedOn = family ? c.i130DenialDate : c.i140DenialDate;
  const last = (family ? c.i130ApprovalDate : c.i140ApprovalDate) ? null : motionDeadline(deniedOn);
  if (!deniedOn || !last) return null;
  return family ? { form: "I-130", to: "BIA", on: "EOIR-29", deniedOn, ...last } : { form: petitionFormOf(c), to: "AAO", on: "I-290B", deniedOn, ...last };
}
