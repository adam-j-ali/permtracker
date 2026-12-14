/**
 * Whether an H-4 spouse of an H-1B worker can apply for a work permit (Form I-765, category (c)(26)). Two ways in, read
 * Monday, December 14 2026:
 *  - 8 CFR 214.2(h)(9)(iv) (eCFR, title 8 up to date as of December 10 2026): "An H-4 nonimmigrant spouse of an H-1B
 *    nonimmigrant may be eligible for employment authorization only if the H-1B nonimmigrant is the beneficiary of an
 *    approved Immigrant Petition for Alien Worker, or successor form, or the H-1B nonimmigrant's period of stay in H-1B
 *    status is authorized in the United States under sections 106(a) and (b) of the American Competitiveness in the
 *    Twenty-first Century Act of 2000 (AC21)". The application also shows
 *    that "the H-1B beneficiary is currently in H-1B status, and the H-4 nonimmigrant spouse is currently in H-4 status".
 *  - USCIS, "Employment Authorization for Certain H-4 Dependent Spouses" (last reviewed August 2 2024): the H-1B spouse
 *    "Is the principal beneficiary of an approved Form I-140" or "Has been granted H-1B status under sections 106(a)
 *    and (b) of AC21", and "You must receive an Employment Authorization Document ... before you may begin working".
 *
 * Either one is enough. The answers are the reader's; whether a petition is approved or a stay granted is USCIS's record.
 */
export type H4EadBasis = "i140" | "ac21" | "both";

export interface H4EadAnswers {
  /** The H-1B spouse is the principal beneficiary of an approved I-140. */
  approvedI140: boolean;
  /** The H-1B spouse has been granted H-1B status past six years under AC21 106(a) and (b). */
  ac21Extension: boolean;
}

export interface H4EadEligibility {
  eligible: boolean;
  basis: H4EadBasis | null;
}

export function h4EadEligibility(a: H4EadAnswers): H4EadEligibility {
  const basis: H4EadBasis | null = a.approvedI140 && a.ac21Extension ? "both" : a.approvedI140 ? "i140" : a.ac21Extension ? "ac21" : null;
  return { eligible: basis !== null, basis };
}
