/**
 * CW-1 as a kind of case: the Northern Mariana Islands' temporary worker program, an employer's labor certification
 * (Form ETA-9142C) and its I-129CW petition. It holds the H-2 fields, by its own rules (perm/calculators/h2.ts).
 *
 * Closed until the Privacy Policy names it: its line covers "an H-1B or H-2 case". The switch is the Convex env var
 * CW1_CASES_OPEN, set with `npx convex env set CW1_CASES_OPEN on`; anything but "on" is off. While off, every save of a
 * CW-1 case is refused (convex/cases.ts), a CW-1 number isn't added (convex/myRoad.ts), and the pages, which ask
 * myRoad.cw1CasesOpen, don't offer the kind.
 *
 * @module
 */

export const CW1_CLOSED = "CW-1 cases aren't open yet.";

export function cw1CasesOpen(): boolean {
  return process.env.CW1_CASES_OPEN === "on";
}

/** Why a save can't make a case CW-1, or null. One that already is keeps its kind: the form sends every field back. */
export function cw1Refused(sent: { caseType?: unknown }, open: boolean, kept: { caseType?: unknown } = {}): string | null {
  return !open && sent.caseType === "cw1" && kept.caseType !== "cw1" ? CW1_CLOSED : null;
}
