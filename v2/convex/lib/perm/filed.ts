/**
 * Whether a filing has been made, for every rule that stops, starts or counts on it: the deadlines, the closing of a
 * case past one, the lists and the case page's windows. A filing is on the case by its day, by the number the agency
 * gave it (`stepsBegun`), by its receipt day, or by a decision on it: nothing is decided that wasn't filed.
 *
 * Each reads its own step's facts and no other's: a later step says more on the road (road/caseRoadView.ts PROOFS), but
 * a deadline dropped on a guess is one missed.
 */
import { hasNoGreenCard, travelDocumentOnAsylum, workPermitOnAsylum } from "./greenCard";
import { stepsBegun, type StepsBegunInput } from "./statusCalculation";

/** What the filings are read from, as a case or a page holds it: an empty string or a null says nothing. */
export type FiledInput = { [K in keyof StepsBegunInput]?: string | null } & {
  caseBasis?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  i130ApprovalDate?: string | null;
  i130DenialDate?: string | null;
  i140ReceiptDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i485ApprovalDate?: string | null;
  i485DenialDate?: string | null;
};

/** The numbers these read, which whatever hands a case on to a deadline rule has to carry beside its dates. */
export const FILING_NUMBER_FIELDS = [
  "caseNumber",
  "eta9089CaseNumber",
  "i140ReceiptNumber",
  "i485ReceiptNumber",
  "i485jReceiptNumber",
  "eadReceiptNumber",
  "apReceiptNumber",
] as const;
export type FilingNumberField = (typeof FILING_NUMBER_FIELDS)[number];
export type FilingNumbers = Partial<Record<FilingNumberField, string>>;

/** Each of those numbers the case holds, and nothing else: a case with none adds no key. */
export function filingNumbersOf(c: Partial<Record<FilingNumberField, string | null>>): FilingNumbers {
  const out: FilingNumbers = {};
  for (const field of FILING_NUMBER_FIELDS) {
    const value = c[field];
    if (value) out[field] = value;
  }
  return out;
}

/** A form this case knows only by the day USCIS received it: a law firm often keeps that day and not the filing day. */
export function receivedOnly(c: object, form: "i130" | "i140" | "i485"): boolean {
  const f = c as Record<string, unknown>;
  return !f[`${form}FilingDate`] && !!f[`${form}ReceiptDate`];
}

/** The case without a filing day still ahead of `today`: a day someone plans to file on, which isn't a filing yet. */
export function withoutPlannedFilings<T extends object>(c: T, today: string): T {
  const out = { ...c } as Record<string, unknown>;
  for (const field of ["pwdFilingDate", "eta9089FilingDate", "i140FilingDate", "i485FilingDate"]) {
    const day = out[field];
    if (typeof day === "string" && day > today) out[field] = undefined;
  }
  return out as T;
}

const begun = (c: FiledInput) => stepsBegun(c as StepsBegunInput);

/** The ETA 9089 is filed. A wage request's number or an office's own reference in the DOL case number box isn't one. */
export function eta9089Filed(c: FiledInput): boolean {
  return begun(c).eta9089;
}

/** A family case's I-130 is filed. */
export function i130Filed(c: FiledInput): boolean {
  return begun(c).i130 || !!c.i130ApprovalDate || !!c.i130DenialDate;
}

/**
 * The filings on the case with no filing day typed, by name, for a reader that sees only days (the assistant): it names
 * the form and gives nothing of the number.
 */
export function filedWithoutDay(c: FiledInput): string[] {
  const out: string[] = [];
  if (!c.eta9089FilingDate && eta9089Filed(c)) out.push("ETA 9089");
  if (!c.i130FilingDate && i130Filed(c)) out.push("I-130");
  if (!c.i140FilingDate && i140Filed(c)) out.push("I-140");
  if (!c.i485FilingDate && i485Filed(c)) out.push("I-485");
  return out;
}

/** The I-140 is filed. */
export function i140Filed(c: FiledInput): boolean {
  return begun(c).i140;
}

/**
 * The I-485 is filed. Its Supplement J, or a work permit or travel document filed on it, says so too; an asylum
 * case's come before it, with the I-589, and one on a road with no green card (TPS, DACA, an H-4's) on that road's
 * own form, so neither does.
 */
export function i485Filed(c: FiledInput): boolean {
  const none = hasNoGreenCard(c);
  const own = {
    ...c,
    ...(none || workPermitOnAsylum(c) ? { eadReceiptNumber: undefined } : {}),
    ...(none || travelDocumentOnAsylum(c) ? { apReceiptNumber: undefined } : {}),
  };
  return begun(own).i485 || !!c.i485FilingDate || !!c.i485ReceiptDate || !!c.i485ApprovalDate || !!c.i485DenialDate;
}
