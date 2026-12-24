/**
 * What can follow a denial of a filing that isn't a green card petition or an I-485 (deniedPetition.ts, motionDeadline.ts
 * have those), and its last day: an N-400, an I-751, an H-1B's, an H-2's, a CW-1's or an O-1's I-129, a K-1's I-129F, a
 * TPS I-821, a DACA I-821D, an I-730, an OPT's or an H-4's I-765, an I-539, and the work permit's I-765 and travel
 * document's I-131 a case holds beside its own filing. And the same for an I-129 whose approval USCIS took back.
 *
 * The rules, read on Thursday, December 24 2026 (Cornell's copy of 8 CFR, and USCIS's own page for the N-336):
 *  - N-400, 8 CFR 336.2(a): the applicant "may request a hearing on the denial ... within thirty days after the applicant
 *    receives the notice of denial". USCIS's N-336 page: "within 30 calendar days of receiving the decision ... (or
 *    within 33 calendar days if we mailed the decision to you)", and a late one is generally rejected. Counted here from
 *    the date on the decision, which is never later than the day it was received.
 *  - H-1B, 8 CFR 214.2(h)(12)(i); O-1, 214.2(o)(9)(i); K-1, 214.2(k)(4): a denied petition may be appealed under part 103,
 *    by the petitioner: 103.3(a)(1)(iii)(B) leaves out "the beneficiary of a visa petition". 103.3(a)(2)(i): 30 days.
 *  - A revoked I-129, on the days in ../../laterDecisions.ts: 214.2(h)(12)(ii), 214.2(o)(9)(ii) and 214.2(w)(28): one
 *    "revoked on notice ... may be appealed under part 103", and "automatic revocations may not be appealed". Part 103's
 *    30 days hold: the 15 of 205.2(d) are an immigrant petition's (deniedPetition.ts).
 *  - H-2, 214.2(h)(12)(i), as an H-1B's. CW-1, 214.2(w)(22): a denied petition "may be appealed to the USCIS Administrative
 *    Appeals Office".
 *  - I-131, 8 CFR 223.2(g): only "a reentry permit or refugee travel document" denial may be appealed, never advance
 *    parole's.
 *  - TPS, 8 CFR 244.10(c): "written notice of his or her right to appeal", except that with a charging document "the alien
 *    shall not have the right to appeal the USCIS decision" and has a judge's "de novo determination" (244.18(b)).
 *  - I-751, 8 CFR 216.4(d)(2): "No appeal shall lie from the decision of the director; however, the alien may seek review of
 *    the decision in removal proceedings", and status "shall be terminated as of the date of the director's written decision".
 *  - I-730, 8 CFR 208.21(e): "No appeal shall lie from this decision". I-765, 274a.13(c), and I-539, 248.3(g): no appeal.
 *  - DACA, 8 CFR 236.23(c)(3): "no administrative appeal", and no "motion to reopen or reconsider a denial".
 *  - A motion on any of the others, 8 CFR 103.5(a)(1)(i): 30 days, with the mail's three (motionDeadline.ts).
 */
import { caseBasisOf, type CaseBasis } from "../greenCard";
import { petitionRevokedOn } from "../../laterDecisions";
import { caseTypeOf, type CaseType } from "../workVisa";
import { motionDeadline, type MotionDeadline } from "./motionDeadline";

/** What the decision can be taken to: a hearing, an appeal or a motion, a motion alone, or neither. */
export type DenialReview = "hearing" | "appeal" | "motion" | "none";
export type DeniedFilingForm = "N-400" | "I-751" | "I-129" | "I-129F" | "I-821" | "I-821D" | "I-730" | "I-765" | "I-539" | "I-131";

interface Rule {
  form: DeniedFilingForm;
  denied: string;
  approved: string;
  review: DenialReview;
}
const OWN: Partial<Record<CaseBasis, Rule>> = {
  n400: { form: "N-400", denied: "n400DenialDate", approved: "n400ApprovalDate", review: "hearing" },
  i751: { form: "I-751", denied: "i751DenialDate", approved: "i751ApprovalDate", review: "motion" },
  o1: { form: "I-129", denied: "o1DenialDate", approved: "o1ApprovalDate", review: "appeal" },
  k1: { form: "I-129F", denied: "k1DenialDate", approved: "k1ApprovalDate", review: "appeal" },
  tps: { form: "I-821", denied: "i821DenialDate", approved: "i821ApprovalDate", review: "appeal" },
  daca: { form: "I-821D", denied: "i821dDenialDate", approved: "i821dApprovalDate", review: "none" },
  asylum: { form: "I-730", denied: "i730DenialDate", approved: "i730ApprovalDate", review: "motion" },
  opt: { form: "I-765", denied: "optDenialDate", approved: "optApprovalDate", review: "motion" },
  h4: { form: "I-765", denied: "h4DenialDate", approved: "h4ApprovalDate", review: "motion" },
};
const H1B: Rule = { form: "I-129", denied: "h1bDenialDate", approved: "h1bApprovalDate", review: "appeal" };
const H2: Rule = { form: "I-129", denied: "h2PetitionDenialDate", approved: "h2PetitionApprovalDate", review: "appeal" };
const BESIDE: Record<"i539" | "ead" | "ap", Rule> = {
  i539: { form: "I-539", denied: "i539DenialDate", approved: "i539ApprovalDate", review: "motion" },
  ead: { form: "I-765", denied: "eadDenialDate", approved: "eadApprovalDate", review: "motion" },
  ap: { form: "I-131", denied: "apDenialDate", approved: "apApprovalDate", review: "motion" },
};

export interface DeniedFiling {
  form: DeniedFilingForm;
  review: DenialReview;
  deniedOn: string;
  /** USCIS had approved it and took the approval back: `deniedOn` is that day. */
  revoked?: true;
  /** The last day to file it; null where nothing can be filed. */
  last: MotionDeadline | null;
}

/** The case's own filing, or one it holds beside it. */
export type DeniedOf = "case" | keyof typeof BESIDE;

/**
 * The case's own denied or revoked filing, or the I-539, work permit or travel document it holds beside it when that's
 * asked for. Null when none is, or an approval on or after the denial is the later decision.
 */
export function deniedFiling(c: { caseType?: CaseType | null; caseBasis?: CaseBasis | null }, of: DeniedOf = "case"): DeniedFiling | null {
  const type = caseTypeOf(c);
  const rule = of !== "case" ? BESIDE[of] : type === "h1b" ? H1B : type === "green-card" ? OWN[caseBasisOf(c)] : H2;
  if (!rule) return null;
  const revokedOn = of === "case" && rule.form === "I-129" ? petitionRevokedOn(c) : null;
  if (revokedOn) return { form: rule.form, review: rule.review, deniedOn: revokedOn, revoked: true, last: motionDeadline(revokedOn) };
  const held = c as Record<string, unknown>;
  const day = (f: string) => (typeof held[f] === "string" && held[f] ? (held[f] as string) : null);
  const deniedOn = day(rule.denied);
  const approved = day(rule.approved);
  const last = motionDeadline(deniedOn);
  if (!deniedOn || !last || (approved && approved >= deniedOn)) return null;
  return { form: rule.form, review: rule.review, deniedOn, last: rule.review === "none" ? null : last };
}
