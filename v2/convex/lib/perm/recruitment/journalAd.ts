/**
 * A professional journal ad in place of one of the two Sunday newspaper ads.
 *
 * 20 CFR 656.17(e)(1)(i)(B)(4), read from eCFR on Dec 22 2026: "If the job involved in the application requires
 * experience and an advanced degree, and a professional journal normally would be used to advertise the job
 * opportunity, the employer may, in lieu of one of the Sunday advertisements, place an advertisement in the
 * professional journal most likely to bring responses from able, willing, qualified, and available U.S. workers."
 *
 * The rule sits under professional occupations, (e)(1), so the choice counts only while the case is marked as one, and
 * only when the person made it: nothing here works it out from a date or a job title. The case keeps the journal ad
 * where the second ad's date is, so everything that counts two ads still counts two. What changes is what the rule
 * says about that ad: it needn't run on a Sunday, or a week from the other ad, or after it. It is still one of the
 * mandatory steps, at least 30 and no more than 180 days before the filing.
 */

export interface SecondAdChoice {
  isProfessionalOccupation?: boolean | null;
  /** The person's own choice on the case: the second ad ran, or will run, in a professional journal. */
  sundayAdSecondInJournal?: boolean | null;
}

/** Whether the case's second ad is a professional journal's. */
export function secondAdInJournal(c: SecondAdChoice): boolean {
  return c.isProfessionalOccupation === true && c.sundayAdSecondInJournal === true;
}

/** When the journal is allowed, for whoever is asked to choose it. */
export const JOURNAL_AD_RULE =
  "Allowed only when the job needs both experience and an advanced degree, and a professional journal is where such a job is normally advertised.";
