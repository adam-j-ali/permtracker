/**
 * A derivative: a spouse's or child's case that rides on the main applicant's petition (convex/households.ts). It has
 * no wage request, PERM, I-140 or I-130 of its own: those are the main case's, and so are its kind, its category and its
 * priority date. Its own road starts at the visa bulletin line, then the I-485 or the consulate, then the card. A spouse
 * or child with a case of their own isn't one (Dec 19 2026 review: "does your spouse have their own case, or are they a
 * beneficiary on your case").
 */
export function isDerivative(c: { derivative?: unknown; householdOf?: unknown }): boolean {
  return c.derivative === true && typeof c.householdOf === "string" && c.householdOf !== "";
}

/** What a derivative takes from its main case, read afresh each time it's read (withMainFacts). */
export const FROM_MAIN = ["caseBasis", "ebCategory", "i140Category", "familyCategory"] as const;

/**
 * A derivative as it's read: its main case's kind and category, and the main case's priority date as `mainPriorityDate`
 * (casePriorityDate reads it). Any other case goes as it is.
 */
export function withMainFacts<T extends Record<string, unknown>>(c: T, main: Record<string, unknown> | null | undefined, mainPriorityDate: string | null): T {
  if (!isDerivative(c) || !main) return c;
  const out: Record<string, unknown> = { ...c, mainPriorityDate };
  for (const f of FROM_MAIN) out[f] = main[f];
  return out as T;
}
