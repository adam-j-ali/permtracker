/**
 * The forms USCIS sells premium processing for (USCIS, "How Do I Request Premium Processing?", read Dec 8 2026): the
 * I-129 and I-140, the work permit for students' OPT and STEM OPT, the I-539 for F, M and J. Kept small for client code;
 * `premium-forms.test.ts` holds it equal to the form registry's premium lines (src/lib/uscisForms.ts).
 */
export const PREMIUM_FORMS: ReadonlySet<string> = new Set(["I-129", "I-140", "I-765", "I-539"]);

/** Whether a form's months count premium cases, which USCIS decides in weeks. */
export function offersPremium(form: string): boolean {
  return PREMIUM_FORMS.has(form.toUpperCase());
}
