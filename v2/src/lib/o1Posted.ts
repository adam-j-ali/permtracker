/**
 * The O petitions' row in USCIS's posted times and premium processing's rule for them: one place for the O-1
 * processing time page (src/lib/o1Visa.ts) and a person's own O-1 road (src/lib/caseStepEstimates.ts), kept in a module
 * of its own so the case page doesn't carry the page's words.
 */

import type { PremiumRule } from "@/lib/postedTimePage";

/** The O petitions' row in `uscis_posted_times`. */
export const O_POSTED = { form: "I-129", subtype: "137-O" } as const;

/**
 * USCIS's premium processing page lists O-1 and O-2 petitions under Form I-129's "adjudicative action to be taken
 * within 15 business days" (read Dec 9 2026 and again Dec 14 2026; USCIS's own date on the page, Nov 10 2026), as 8 CFR
 * 106.4(e)(6) does (eCFR, current to Dec 10 2026). The clock starts when USCIS receives Form I-907, and a request for
 * evidence stops it; a new one starts when USCIS receives the answer (106.4(f)(3)).
 */
export const O_PREMIUM = {
  businessDays: 15,
  quote: "adjudicative action to be taken within 15 business days",
  lists: "O-1 and O-2 petitions on Form I-129",
  forOne: "an O-1 or O-2 petition",
  source: {
    name: "How Do I Request Premium Processing?",
    href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
    updated: "2026-11-10",
    read: "2026-12-09",
  },
} as const satisfies PremiumRule;
