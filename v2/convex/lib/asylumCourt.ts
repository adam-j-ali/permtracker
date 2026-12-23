/**
 * An asylum case in immigration court: what each hearing's adjournment code did to the 180-day work permit clock, the
 * day a judge decided the case and the day a higher court sent it back. src/lib/asylumCourtClock.ts counts from them.
 *
 * Closed until the Privacy Policy names them: the switch is the Convex env var ASYLUM_COURT_CLOCK_OPEN, set with
 * `npx convex env set ASYLUM_COURT_CLOCK_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages, which ask myRoad.asylumCourtClockOpen, offer none and count nothing from them.
 *
 * Personal-only: the two days are in PERSONAL_ONLY_FIELDS (perm/greenCard.ts), and a hearing's code goes nowhere its
 * hearing goes but the case's own page: the calendar (lib/caseDates.ts) reads a hearing's day and kind alone.
 *
 * THE CODES are EOIR's own: Policy Manual, Part VII, Appendix M, "Immigration Court Adjournment Codes", the five tables
 * with an "EAD Clock Effect" column (the page dated June 26 2026, read December 7 2026): 60 codes, of which 48 run the
 * clock, 7 stop it and 5 leave it as it was. Its footnote to 8A and 8B, which stop it: "The EAD clock runs when this
 * adjournment code is used for a decision granting a change of venue." So each of those two is offered both ways.
 */
import { isValidISODate } from "./dateValidation";
import type { CourtHearing } from "./courtHearings";

export type ClockEffect = "runs" | "stops" | "neutral";

const CODES: readonly (readonly [code: string, name: string, effect: ClockEffect])[] = [
  ["01", "Respondent to seek representation", "stops"],
  ["02", "Preparation - respondent/attorney/representative", "stops"],
  ["11", "Other no-show by respondent/respondent's attorney or rep.", "stops"],
  ["12", "Other respondent/respondent's attorney/representative request", "stops"],
  ["22", "Respondent or Rep. rejected earliest hearing", "neutral"],
  ["26", "Respondent request for an in-person hearing", "runs"],
  ["30", "Consolidation with family members", "runs"],
  ["36", "Respondent delayed records/fingerprint check", "stops"],
  ["45", "Joint request of both parties", "runs"],
  ["5A", "Hearing advanced by motion", "neutral"],
  ["7A", "DHS application process - respondent initiated", "runs"],
  ["03", "Preparation - DHS", "runs"],
  ["04", "DHS or DHS administrative file unavailable for hearing", "runs"],
  ["09", "Respondent in custody (DHS/HHS/IHP) not presented", "runs"],
  ["27", "DHS request for an in-person hearing", "runs"],
  ["44", "Cooperating witness/law enforcement", "runs"],
  ["47", "New charge filed by DHS", "runs"],
  ["5D", "Hearing advanced by motion", "neutral"],
  ["66", "DHS delayed due to biometrics", "runs"],
  ["PD", "Prosecutorial Discretion", "runs"],
  ["9A", "Docket Management (Postpone hearing)", "runs"],
  ["9B", "Docket Management (Advance hearing)", "neutral"],
  ["9C", "Docket Management (Case moved/Off-Calendar)", "runs"],
  ["13", "Insufficient time to complete hearing", "runs"],
  ["28", "IJ determined an in-person hearing is necessary", "runs"],
  ["34", "IJ leave", "runs"],
  ["3A", "IJ detail", "runs"],
  ["4C", "Interpreter appeared but wrong language or dialect", "runs"],
  ["64", "IJ reassignment", "runs"],
  ["RD", "Reserved decision - suspension/cancellation", "runs"],
  ["RR", "Reserved decision", "runs"],
  ["10", "Notice sent/served incorrectly", "runs"],
  ["17", "MC to IC - merits hearing", "runs"],
  ["1A", "Case transferred from non-detained to detained docket", "runs"],
  ["1B", "Case transferred from detained to non-detained docket", "runs"],
  ["1C", "Case transferred from detained to detained docket", "runs"],
  ["25", "To allow for scheduling of priority case", "runs"],
  ["31", "RC to SC merits hearing", "runs"],
  ["32", "Interpreter not ordered", "runs"],
  ["33", "Interpreter ordered, but FTA", "runs"],
  ["46", "Video malfunction", "runs"],
  ["48", "Interpreter appeared but disqualified", "runs"],
  ["4A", "Technical malfunction (not video)", "runs"],
  ["4B", "Interpreter must leave", "runs"],
  ["4E", "ROP missing", "runs"],
  ["4F", "Telephonic interpreter unavailable", "runs"],
  ["59", "Court closure/postponement", "runs"],
  ["61", "Appointment of Qualified Representative", "runs"],
  ["62", "Competency", "runs"],
  ["7J", "UAC I-589 Pending at USCIS", "runs"],
  ["8A", "IJ completion prior to hearing", "stops"],
  ["8A-venue", "IJ completion prior to hearing, with a change of venue granted", "runs"],
  ["8B", "IJ completion at hearing", "stops"],
  ["8B-venue", "IJ completion at hearing, with a change of venue granted", "runs"],
  ["8C", "Charging document not received", "neutral"],
  ["99", "Data entry error", "runs"],
  ["9V", "Vacated master calendar hearing", "runs"],
  ["D4", "Reset for dedicated docket", "runs"],
  ["F4", "FERM resets", "runs"],
  ["T4", "T42 resets", "runs"],
  ["TQ", "Placed in trial queue", "runs"],
  ["RO", "Reset order", "runs"],
];

export interface AdjournmentCode {
  /** As the case keeps it: EOIR's code, or 8A-venue and 8B-venue for those two with a change of venue granted. */
  value: string;
  /** EOIR's code, as the hearing notice or the court's history prints it. */
  code: string;
  name: string;
  effect: ClockEffect;
}

/** Every code, in the order of the code itself, as a person looks one up. */
export const ADJOURNMENT_CODES: readonly AdjournmentCode[] = CODES.map(([value, name, effect]) => ({
  value,
  code: value.replace(/-venue$/, ""),
  name,
  effect,
})).sort((a, b) => a.value.localeCompare(b.value, "en-US"));

const VENUE = "-venue";

/** EOIR's 60 codes once each, as its list prints them: 8A and 8B without their change of venue. */
export const LISTED_CODES: readonly AdjournmentCode[] = ADJOURNMENT_CODES.filter((c) => c.value === c.code);

/** Whether a code's effect turns on a change of venue the judge granted (8A and 8B). */
export function venueAsked(code: string): boolean {
  return BY_VALUE.has(`${code}${VENUE}`);
}

/** The value a case keeps for a code, with the answer to whether the judge moved the case to another court. */
export function codeWithVenue(code: string, moved: boolean): string {
  return moved && venueAsked(code) ? `${code}${VENUE}` : code;
}

const BY_VALUE = new Map(ADJOURNMENT_CODES.map((c) => [c.value, c]));

/** One kept code, or null for none and for one the list doesn't hold. */
export function adjournmentCode(value: string | null | undefined): AdjournmentCode | null {
  return value ? (BY_VALUE.get(value) ?? null) : null;
}

/** The two days, each clearable on update. */
export const ASYLUM_COURT_FIELDS = ["asylumJudgeDecisionDate", "asylumRemandDate"] as const;
export type AsylumCourtField = (typeof ASYLUM_COURT_FIELDS)[number];

export const ASYLUM_COURT_LABELS: Record<AsylumCourtField, string> = {
  asylumJudgeDecisionDate: "Judge decided the case",
  asylumRemandDate: "Sent back by a higher court",
};

export const ASYLUM_COURT_CLOSED = "A hearing's adjournment code, the judge's decision and a remand can't be kept yet.";
export const ASYLUM_COURT_KIND = "Only an asylum case holds an adjournment code, a judge's decision or a remand.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function asylumCourtClockOpen(): boolean {
  return process.env.ASYLUM_COURT_CLOCK_OPEN === "on";
}

type Facts = Partial<Record<AsylumCourtField, string | null | undefined>> & {
  i589FilingDate?: string | null;
  courtHearings?: readonly CourtHearing[] | null;
};

/**
 * Why a save can't keep what it sends, or null: a new value while the switch is off, or on a case that isn't asylum. A
 * clear, an absent field and what the case already holds are always taken: the form sends every field back. `outcomes`:
 * whether any case in court may keep the day the judge decided it (CASE_OUTCOMES_OPEN, caseOutcomes.ts).
 */
export function asylumCourtRefused(sent: Facts, open: boolean, asylum: boolean, kept: Facts = {}, outcomes = false): string | null {
  const codes = new Map((kept.courtHearings ?? []).map((h) => [h.id, h.adjournment]));
  const added =
    ASYLUM_COURT_FIELDS.some((f) => !!sent[f] && sent[f] !== kept[f] && !(outcomes && f === "asylumJudgeDecisionDate")) ||
    (sent.courtHearings ?? []).some((h) => !!h.adjournment && h.adjournment !== codes.get(h.id));
  if (!added) return null;
  return !open ? ASYLUM_COURT_CLOSED : !asylum ? ASYLUM_COURT_KIND : null;
}

/** Each day's name in a refused save, which the form reads back to its box (parseServerValidationError). */
const SAVE_NAMES: Record<AsylumCourtField, string> = {
  asylumJudgeDecisionDate: "asylum_judge_decision_date",
  asylumRemandDate: "asylum_remand_date",
};

/** What's wrong with the days or the codes as a save leaves them: the field to say it at, and the sentence. */
export function asylumCourtProblems(c: Facts, today: string): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  const decided = c.asylumJudgeDecisionDate;
  const remanded = c.asylumRemandDate;
  for (const f of ASYLUM_COURT_FIELDS) {
    const day = c[f];
    if (!day) continue;
    if (!isValidISODate(day)) out.push({ field: SAVE_NAMES[f], message: "This needs a real day (YYYY-MM-DD)" });
    else if (day > today) out.push({ field: SAVE_NAMES[f], message: "This day hasn't come yet" });
  }
  if (out.length === 0) {
    if (decided && c.i589FilingDate && decided < c.i589FilingDate) {
      out.push({ field: "asylum_judge_decision_date", message: "The judge can't decide the case before the I-589 was filed" });
    }
    if (remanded && !decided) {
      out.push({ field: "asylum_judge_decision_date", message: "Add the day the judge decided the case too: the days on appeal count from it" });
    } else if (remanded && decided && remanded < decided) {
      out.push({ field: "asylum_remand_date", message: "The case can't be sent back before the judge decided it" });
    }
  }
  if ((c.courtHearings ?? []).some((h) => !!h.adjournment && !BY_VALUE.has(h.adjournment))) {
    out.push({ field: "court_hearings", message: "Pick the adjournment code from the list" });
  }
  return out;
}

/** The two days when a new case holds them, and nothing else. */
export function asylumCourtOf(c: Facts): Partial<Record<AsylumCourtField, string>> {
  const out: Partial<Record<AsylumCourtField, string>> = {};
  for (const f of ASYLUM_COURT_FIELDS) if (c[f]) out[f] = c[f];
  return out;
}
