/**
 * The person's own Form I-539, to extend their stay or change their status, kept as days on the case it belongs beside:
 * its receipt, its filing day, its biometrics, a request for evidence on it, and the decision. It's no kind of case and
 * moves no stage: a person files one while something else is pending, so any green card or OPT case can hold it.
 *
 * Closed until the Privacy Policy names it (its receipts line names the I-130, the I-485, Supplement J, the work permit
 * and the travel document). The switch is the Convex env var I539_OPEN, set with `npx convex env set I539_OPEN on`;
 * anything but "on" is off. While off, every save refuses a new value (convex/cases.ts), nothing reminds about it or
 * sends it to a calendar (switchedDeadlines.ts), and the pages ask myRoad.i539Open before offering it.
 *
 * Personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a public
 * figure. The request's days are its own fields, never one of the case's rfeEntries, so none of those readers meets it.
 *
 * @module
 */

export const I539_RECEIPT_FIELD = "i539ReceiptNumber" as const;
/** The form, as USCIS names it on a receipt. */
export const I539_FORM = "I-539";

/** The days, in the order they come. */
export const I539_DATE_FIELDS = [
  "i539FilingDate",
  "i539BiometricsDate",
  "i539RfeDate",
  "i539RfeDueDate",
  "i539RfeAnsweredDate",
  "i539ApprovalDate",
  "i539DenialDate",
] as const;
export type I539DateField = (typeof I539_DATE_FIELDS)[number];

export const I539_FIELDS = [I539_RECEIPT_FIELD, ...I539_DATE_FIELDS] as const;
export type I539Field = (typeof I539_FIELDS)[number];
export type I539Facts = Partial<Record<I539Field, string | null | undefined>>;

/** What each is called wherever the person reads it. */
export const I539_LABELS: Record<I539Field, string> = {
  i539ReceiptNumber: "I-539 receipt number",
  i539FilingDate: "I-539 filed",
  i539BiometricsDate: "I-539 biometrics",
  i539RfeDate: "Request for evidence came",
  i539RfeDueDate: "Answer due",
  i539RfeAnsweredDate: "Answer sent",
  i539ApprovalDate: "I-539 approved",
  i539DenialDate: "I-539 denied",
};

/**
 * The longest USCIS gives to answer a request on an I-539, and the mailing days it adds inside the US: the USCIS Policy
 * Manual, volume 1, part E, chapter 6, the table of standard timeframes (30 days, 3 for mailing) and its footnote 101:
 * "a maximum response time of only 30 days applies to RFEs for Form I-539 filings." Other forms get up to 84.
 */
export const I539_RFE_DAYS = 30;
export const I539_RFE_MAIL_DAYS = 3;

/** What a save that sends one is told while the switch is off. */
export const I539_CLOSED = "An I-539 can't be kept on a case yet.";
/** What a save that sends one on a case that can't hold it is told. */
export const I539_KIND = "This kind of case can't hold an I-539.";

/** Whether this deployment keeps it: only "on" opens it. Read from its env var, server side. */
export function i539Open(): boolean {
  return process.env.I539_OPEN === "on";
}

/** The cases no I-539 sits beside: a case on a form alone (an I-539 there is its own), a permanent resident's own two, and an H-1B's or H-2's, which is the petition's. */
export function holdsI539(c: { caseBasis?: unknown; caseType?: unknown }): boolean {
  if (c.caseBasis === "n400" || c.caseBasis === "i751" || c.caseBasis === "other") return false;
  return !c.caseType || c.caseType === "green-card";
}

/**
 * Why a save can't keep what it sends, or null: a new value while the switch is off, or on a case that can't hold one
 * (`fits` false). A clear, an absent field, or the value the case already holds (`kept`) is always taken.
 */
export function i539Refused(sent: Partial<Record<I539Field, unknown>>, open: boolean, fits: boolean, kept: I539Facts = {}): string | null {
  const fresh = I539_FIELDS.some((f) => typeof sent[f] === "string" && sent[f] !== "" && sent[f] !== kept[f]);
  if (!fresh) return null;
  if (!open) return I539_CLOSED;
  return fits ? null : I539_KIND;
}

/** The fields a save holds a value in, and nothing else. */
export function i539Of(c: I539Facts): Partial<Record<I539Field, string>> {
  return Object.fromEntries(I539_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<I539Field, string>>;
}

/** The I-539 is with USCIS or decided: its receipt or its filing day is saved. */
export function i539Filed(c: I539Facts): boolean {
  return !!(c.i539ReceiptNumber || c.i539FilingDate);
}

export function i539Decided(c: I539Facts): boolean {
  return !!(c.i539ApprovalDate || c.i539DenialDate);
}

/** The day the answer to USCIS's request is due, as its notice prints it, while it waits for one; undefined otherwise. */
export function i539AnswerDue(c: I539Facts): string | undefined {
  return c.i539RfeAnsweredDate || i539Decided(c) ? undefined : c.i539RfeDueDate || undefined;
}
