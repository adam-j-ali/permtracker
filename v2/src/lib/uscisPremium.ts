/**
 * The forms USCIS sells premium processing for (USCIS, "How Do I Request Premium Processing?", read Dec 8 2026): the
 * I-129 and I-140, the work permit for students' OPT and STEM OPT, the I-539 for F, M and J. Kept small for client code:
 * the list is the premium clock's own (PREMIUM_BUSINESS_DAYS, read from its file alone), and `premium-forms.test.ts`
 * holds it equal to the form registry's premium lines (src/lib/uscisForms.ts).
 */
import { PREMIUM_BUSINESS_DAYS } from "@convex/lib/perm/calculators/premiumClock";

export const PREMIUM_FORMS: ReadonlySet<string> = new Set(Object.keys(PREMIUM_BUSINESS_DAYS));

/** Whether a form's months count premium cases, which USCIS decides in weeks. */
export function offersPremium(form: string): boolean {
  return PREMIUM_FORMS.has(form.toUpperCase());
}
