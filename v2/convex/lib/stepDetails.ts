/**
 * Three facts of a step a case had nowhere to keep: the fingerprint appointment on an asylum case, the day of an I-130's
 * interview, and the I-907's own receipt number. And the calendars a person connects may carry the two appointments and
 * the asylum interview, each by the switch in Settings its kind already has.
 *
 * Closed until the Privacy Policy names them: the switch is the Convex env var STEP_DETAILS_OPEN, set with
 * `npx convex env set STEP_DETAILS_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts), the pages, which ask myRoad.stepDetailsOpen, offer none, and no connected calendar gets an event
 * for any of the three appointments (lib/caseDates.ts calendarSyncCase).
 *
 * Personal-only (PERSONAL_ONLY_FIELDS, perm/greenCard.ts): never read by the assistant, a firm's client view or a public
 * figure. None of them is reminded by email, and the I-907's receipt is kept to read, never watched: USCIS's news about
 * premium processing comes on the petition's own receipt.
 *
 * An appointment is a day ahead as often as a day past, so a future day is taken. Neither is held to the case's decision:
 * a claim sent back or a petition reopened can have an interview after one.
 */
import { isValidISODate } from "./dateValidation";

export const STEP_DETAIL_DATE_FIELDS = ["asylumBiometricsDate", "i130InterviewDate"] as const;
export const STEP_DETAIL_FIELDS = [...STEP_DETAIL_DATE_FIELDS, "i907ReceiptNumber"] as const;
export type StepDetailField = (typeof STEP_DETAIL_FIELDS)[number];
export type StepDetailFacts = Partial<Record<StepDetailField, string | null | undefined>>;

export const STEP_DETAIL_LABELS: Record<StepDetailField, string> = {
  asylumBiometricsDate: "Asylum fingerprints",
  i130InterviewDate: "I-130 interview",
  i907ReceiptNumber: "I-907 receipt number",
};

export const STEP_DETAILS_CLOSED = "This can't be kept on a case yet.";
const WRONG_CASE: Record<StepDetailField, string> = {
  asylumBiometricsDate: "Only an asylum case holds this appointment.",
  i130InterviewDate: "Only a family case holds an I-130 interview.",
  i907ReceiptNumber: "Only a case whose form can have premium processing holds an I-907.",
};

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function stepDetailsOpen(): boolean {
  return process.env.STEP_DETAILS_OPEN === "on";
}

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function stepDetailsRefused(
  sent: StepDetailFacts,
  open: boolean,
  fits: Record<StepDetailField, boolean>,
  kept: StepDetailFacts = {},
): string | null {
  const added = STEP_DETAIL_FIELDS.filter((f) => !!sent[f] && sent[f] !== kept[f]);
  if (added.length === 0) return null;
  if (!open) return STEP_DETAILS_CLOSED;
  const wrong = added.find((f) => !fits[f]);
  return wrong ? WRONG_CASE[wrong] : null;
}

/** The filing days the two appointments follow. */
export const STEP_DETAIL_FILINGS = { asylumBiometricsDate: "i589FilingDate", i130InterviewDate: "i130FilingDate" } as const;
export type StepDetailCheck = StepDetailFacts & { i589FilingDate?: string | null; i130FilingDate?: string | null };

/** What's wrong with them as a save leaves them: the field to say it at, and the sentence. */
export function stepDetailsProblems(c: StepDetailCheck): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  for (const f of STEP_DETAIL_DATE_FIELDS) {
    const day = c[f];
    const filed = c[STEP_DETAIL_FILINGS[f]];
    if (!day) continue;
    if (!isValidISODate(day)) out.push({ field: f, message: "This needs a real day (YYYY-MM-DD)" });
    else if (filed && day < filed) out.push({ field: f, message: `This can't come before the ${f === "i130InterviewDate" ? "I-130" : "I-589"} was filed` });
  }
  if (c.i907ReceiptNumber && !/^[A-Z]{3}\d{10}$/.test(c.i907ReceiptNumber.toUpperCase().replace(/[^A-Z0-9]/g, ""))) {
    out.push({ field: "i907ReceiptNumber", message: "A USCIS receipt number is three letters and ten digits" });
  }
  return out;
}

/** The fields a new case holds a value in, and nothing else. */
export function stepDetailsOf(c: StepDetailFacts): Partial<Record<StepDetailField, string>> {
  const out: Partial<Record<StepDetailField, string>> = {};
  for (const f of STEP_DETAIL_FIELDS) if (c[f]) out[f] = c[f];
  return out;
}
