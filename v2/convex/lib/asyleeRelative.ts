/**
 * An asylee's Form I-730 for a spouse or child: its receipt, its filing day and USCIS's decision, kept on the asylum case
 * it comes from. It's optional and runs beside the wait for a green card, so it moves no stage and stops no step: the
 * asylum step holds it, folded.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var ASYLEE_RELATIVE_OPEN, set with
 * `npx convex env set ASYLEE_RELATIVE_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages, which ask myRoad.asyleeRelativeOpen, offer none.
 *
 * Personal-only (PERSONAL_ONLY_FIELDS, perm/greenCard.ts): never read by the assistant, a firm's client view or a public
 * figure.
 *
 * THE RULE is 8 CFR 208.21(c) and (d) (read December 23 2026): a separate request "for each qualifying family member must be
 * filed within two years of the date in which the asylee was granted asylum, unless USCIS determines that the filing period
 * should be extended for humanitarian reasons." Only the principal asylee files, so a spouse's or child's own row holds none.
 */
import { asylumStanding, standingJudgeOutcome, type CaseOutcomeFacts } from "./caseOutcomes";
import { isValidISODate } from "./dateValidation";
import { isDerivative } from "./derivative";
import { sameDayYearsOn } from "./time";

export const ASYLEE_RELATIVE_FORM = "I-730";
export const ASYLEE_RELATIVE_DATE_FIELDS = ["i730FilingDate", "i730ApprovalDate", "i730DenialDate"] as const;
export const ASYLEE_RELATIVE_FIELDS = ["i730ReceiptNumber", ...ASYLEE_RELATIVE_DATE_FIELDS] as const;
export type AsyleeRelativeField = (typeof ASYLEE_RELATIVE_FIELDS)[number];
export type AsyleeRelativeFacts = Partial<Record<AsyleeRelativeField, string | null | undefined>>;

export const ASYLEE_RELATIVE_LABELS: Record<AsyleeRelativeField, string> = {
  i730ReceiptNumber: "I-730 receipt number",
  i730FilingDate: "I-730 filed",
  i730ApprovalDate: "I-730 approved",
  i730DenialDate: "I-730 denied",
};

export const ASYLEE_RELATIVE_CLOSED = "An I-730 can't be kept on a case yet.";
const NOT_AN_ASYLEE = "Only the main applicant's asylum case holds an I-730.";
/** Years after the grant an I-730 may be filed in. */
export const ASYLEE_RELATIVE_YEARS = 2;

/** Whether this deployment keeps it: only "on" opens it. Read from its env var, server side. */
export function asyleeRelativeOpen(): boolean {
  return process.env.ASYLEE_RELATIVE_OPEN === "on";
}

/** The one case an I-730 comes from: the main applicant's own asylum case. */
export function holdsAsyleeRelative(c: object): boolean {
  return (c as { caseBasis?: unknown }).caseBasis === "asylum" && !isDerivative(c);
}

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function asyleeRelativeRefused(sent: AsyleeRelativeFacts, open: boolean, fits: boolean, kept: AsyleeRelativeFacts = {}): string | null {
  if (!ASYLEE_RELATIVE_FIELDS.some((f) => !!sent[f] && sent[f] !== kept[f])) return null;
  return !open ? ASYLEE_RELATIVE_CLOSED : fits ? null : NOT_AN_ASYLEE;
}

/** What's wrong with the days as a save leaves them: the field to say it at, and the sentence. */
export function asyleeRelativeProblems(c: AsyleeRelativeFacts, today: string): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  for (const f of ASYLEE_RELATIVE_DATE_FIELDS) {
    const day = c[f];
    if (!day) continue;
    if (!isValidISODate(day)) out.push({ field: f, message: "This needs a real day (YYYY-MM-DD)" });
    else if (day > today) out.push({ field: f, message: "This day hasn't come yet" });
    else if (f !== "i730FilingDate" && c.i730FilingDate && day < c.i730FilingDate) out.push({ field: f, message: "The decision can't come before the I-730 was filed" });
  }
  if (c.i730ApprovalDate && c.i730DenialDate) out.push({ field: "i730DenialDate", message: "An I-730 is approved or denied, never both" });
  return out;
}

/** The fields a new case holds a value in, and nothing else. */
export function asyleeRelativeOf(c: AsyleeRelativeFacts): Partial<Record<AsyleeRelativeField, string>> {
  const out: Partial<Record<AsyleeRelativeField, string>> = {};
  for (const f of ASYLEE_RELATIVE_FIELDS) if (c[f]) out[f] = c[f];
  return out;
}

/** The I-730 is with USCIS or decided. */
export const asyleeRelativeFiled = (c: AsyleeRelativeFacts): boolean => ASYLEE_RELATIVE_FIELDS.some((f) => !!c[f]);

/**
 * The day asylum was granted and the last day to file, or null when the claim is open or denied, or its day isn't on the
 * case. `known` is false when the case holds a decision day and no word of which way it went.
 */
export function asyleeRelativeWindow(c: CaseOutcomeFacts): { granted: string; by: string; known: boolean } | null {
  const standing = asylumStanding(c);
  if (standing !== "granted" && standing !== "decided") return null;
  const granted = standingJudgeOutcome(c) === "asylum" ? c.asylumJudgeDecisionDate : c.asylumDecisionDate;
  if (!granted || !isValidISODate(granted)) return null;
  return { granted, by: sameDayYearsOn(granted, ASYLEE_RELATIVE_YEARS), known: standing === "granted" };
}
