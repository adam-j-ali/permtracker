/**
 * The USCIS receipt numbers a saved case holds, each with the form it belongs to: the one list the case page's
 * receipts, the dashboard's "Your receipts" card and the one-click receipt alert read (convex/caseReceipts.ts).
 *
 * A receipt typed into the case form may carry spaces, dashes or lower case; it's read here the way the receipt
 * alert reads one (`watchableReceipt`), so a number the alert can't watch (too short, masked) isn't listed as one.
 * The same number in two fields is listed once, under the first.
 */
import { asylumStanding } from "./caseOutcomes";
import { otherFormNumber, petitionFormOf, type EbCategory } from "./perm/greenCard";
import { watchableReceipt } from "./uscisWatch";

/**
 * Whether a signed-in account with a proved address turns a saved receipt's alert on in one click, with no
 * confirmation email. On only while the Privacy Policy's receipt alerts part says so (since Nov 29 2026; held by
 * src/lib/__tests__/policy-covers-switches.test.ts). Off, every account takes that confirmation, the way a sign-up on
 * the lookup page does.
 */
export const RECEIPT_ALERT_ONE_CLICK = true;

/** Each receipt field on a case, in the order a case moves through them, with the form USCIS files it under. */
export const CASE_RECEIPT_FIELDS = [
  // A family case's petition comes where an employment case's I-140 does.
  { field: "i130ReceiptNumber", form: "I-130" },
  { field: "i140ReceiptNumber", form: "I-140" },
  { field: "i485ReceiptNumber", form: "I-485" },
  // The I-485's Supplement J, a receipt of its own (./i485jReceipts.ts): watched like the I-485's once it's saved.
  { field: "i485jReceiptNumber", form: "I-485J" },
  { field: "eadReceiptNumber", form: "I-765" },
  { field: "apReceiptNumber", form: "I-131" },
  // A TPS case's application (convex/lib/tps.ts): watched like the others once it's saved.
  { field: "i821ReceiptNumber", form: "I-821" },
  // A DACA case's request (convex/lib/daca.ts), the same way.
  { field: "i821dReceiptNumber", form: "I-821D" },
  // A naturalization case's N-400 (convex/lib/naturalization.ts), the same way.
  { field: "n400ReceiptNumber", form: "N-400" },
  // The person's own O-1 petition (convex/lib/o1Road.ts), filed on Form I-129, the same way.
  { field: "o1ReceiptNumber", form: "I-129" },
  // An OPT case's I-765 (convex/lib/optRoad.ts), after the work permit's, so a green card road's I-765 is always found
  // first by its form.
  { field: "optReceiptNumber", form: "I-765" },
  // An I-751 case's petition to remove the conditions (convex/lib/i751Road.ts), watched like the others once it's saved.
  { field: "i751ReceiptNumber", form: "I-751" },
  // An H-4 spouse's I-765 (convex/lib/h4Road.ts), after the green card road's, like an OPT case's.
  { field: "h4ReceiptNumber", form: "I-765" },
  // A case on any other form alone (convex/lib/otherForm.ts): the form is the one it names (receiptFormOn).
  { field: "otherReceiptNumber", form: "" },
  // A K-1's petition, on its own road (greenCard.ts K1_TEXT_FIELDS).
  { field: "k1ReceiptNumber", form: "I-129F" },
  // An asylee's petition for a spouse or child (convex/lib/asyleeRelative.ts), on their asylum case: watched once saved.
  { field: "i730ReceiptNumber", form: "I-730" },
  // The person's own I-539 (convex/lib/i539.ts), beside whatever the case is: watched once it's saved.
  { field: "i539ReceiptNumber", form: "I-539" },
  // An H-1B or H-2 case's petition (convex/lib/perm/workVisa.ts), filed on Form I-129 as well; last, so a road's own
  // I-129 is always found first by its form.
  { field: "h1bReceiptNumber", form: "I-129" },
  { field: "h2ReceiptNumber", form: "I-129" },
] as const;

/** The day a case keeps for each receipt's decision: its approval, and its denial where the case has one. */
export const RECEIPT_DECIDED_FIELDS: Record<CaseReceiptField, { approved?: string; denied?: string }> = {
  i130ReceiptNumber: { approved: "i130ApprovalDate", denied: "i130DenialDate" },
  i140ReceiptNumber: { approved: "i140ApprovalDate", denied: "i140DenialDate" },
  i485ReceiptNumber: { approved: "i485ApprovalDate", denied: "i485DenialDate" },
  i485jReceiptNumber: {},
  eadReceiptNumber: { approved: "eadApprovalDate", denied: "eadDenialDate" },
  apReceiptNumber: { approved: "apApprovalDate", denied: "apDenialDate" },
  i821ReceiptNumber: { approved: "i821ApprovalDate", denied: "i821DenialDate" },
  i821dReceiptNumber: { approved: "i821dApprovalDate", denied: "i821dDenialDate" },
  n400ReceiptNumber: { approved: "n400ApprovalDate", denied: "n400DenialDate" },
  o1ReceiptNumber: { approved: "o1ApprovalDate", denied: "o1DenialDate" },
  optReceiptNumber: { approved: "optApprovalDate", denied: "optDenialDate" },
  i751ReceiptNumber: { approved: "i751ApprovalDate", denied: "i751DenialDate" },
  h4ReceiptNumber: { approved: "h4ApprovalDate", denied: "h4DenialDate" },
  i730ReceiptNumber: { approved: "i730ApprovalDate", denied: "i730DenialDate" },
  i539ReceiptNumber: { approved: "i539ApprovalDate", denied: "i539DenialDate" },
  h1bReceiptNumber: { approved: "h1bApprovalDate", denied: "h1bDenialDate" },
  h2ReceiptNumber: { approved: "h2PetitionApprovalDate", denied: "h2PetitionDenialDate" },
  k1ReceiptNumber: { approved: "k1ApprovalDate", denied: "k1DenialDate" },
  otherReceiptNumber: { approved: "otherApprovalDate", denied: "otherDenialDate" },
};

/** The petitions of a case kept for a work visa: no green card road's receipt is ever moved in or out of them. */
export const WORK_VISA_RECEIPT_FIELDS: ReadonlySet<string> = new Set(["h1bReceiptNumber", "h2ReceiptNumber"]);

export type CaseReceiptField = (typeof CASE_RECEIPT_FIELDS)[number]["field"];

export interface CaseReceipt {
  field: CaseReceiptField;
  /** The form the field holds a receipt for ("I-485"). */
  form: string;
  /** Upper-cased, three letters and ten digits. */
  receipt: string;
}

export type CaseReceiptSource = Partial<Record<CaseReceiptField, string | null | undefined>> & { ebCategory?: string | null; otherForm?: string | null };

/** The form a case files a receipt field under: the petition's is its category's own (petitionFormOf), and a case on
 *  any other form's is the one it names, "" while it names none. */
export function receiptFormOn(c: { ebCategory?: string | null; otherForm?: string | null }, f: { field: string; form: string }): string {
  if (f.field === "otherReceiptNumber") return otherFormNumber(c.otherForm) ?? "";
  return f.field === "i140ReceiptNumber" ? petitionFormOf({ ebCategory: (c.ebCategory ?? undefined) as EbCategory | undefined }) : f.form;
}

/** The receipts a case holds that can be looked up and watched, in field order, each number once. */
export function receiptsOfCase(c: CaseReceiptSource): CaseReceipt[] {
  const out: CaseReceipt[] = [];
  const seen = new Set<string>();
  for (const { field, form } of CASE_RECEIPT_FIELDS) {
    const raw = c[field];
    const receipt = typeof raw === "string" ? watchableReceipt(raw) : null;
    if (!receipt || seen.has(receipt)) continue;
    const filedOn = receiptFormOn(c, { field, form });
    if (!filedOn) continue;
    seen.add(receipt);
    out.push({ field, form: filedOn, receipt });
  }
  return out;
}

/**
 * Whether a person may turn on the status alert for their own asylum case's I-589: the Convex env var
 * ASYLUM_RECEIPT_ALERTS_OPEN, and only "on" opens it. It waits for its Privacy Policy line, which covers one thing: the
 * hourly check and the email, for the case the person turns it on for.
 *
 * So the I-589 is no CASE_RECEIPT_FIELDS entry. Those start an alert when they're typed, show on a firm's cases and fill
 * days from what USCIS says; this one does none of that (convex/caseReceipts.ts asylumAlert, watchAsylum).
 */
export const asylumReceiptAlertsOpen = (): boolean => process.env.ASYLUM_RECEIPT_ALERTS_OPEN === "on";

/** An asylum case's I-589 receipt, when it's one USCIS can be asked about. */
export function asylumReceiptOf(c: object): string | null {
  const { caseBasis, i589ReceiptNumber } = c as { caseBasis?: unknown; i589ReceiptNumber?: unknown };
  return caseBasis === "asylum" && typeof i589ReceiptNumber === "string" ? watchableReceipt(i589ReceiptNumber) : null;
}

/** Whether the claim is still undecided, so its alert is worth offering. */
export const asylumReceiptWaits = (c: object): boolean => asylumStanding(c) === "open";

/** Every receipt a case may have started an alert for, each with its form: what keeps an alert going. The app's
 * own notices don't read it: the I-589's alert is an email and nothing else. */
export function alertedReceiptsOf(c: CaseReceiptSource): { form: string; receipt: string }[] {
  const asylum = asylumReceiptOf(c);
  return [...receiptsOfCase(c), ...(asylum ? [{ form: "I-589", receipt: asylum }] : [])];
}

/** The form a receipt field holds, or null for a field that isn't one. */
export function formOfReceiptField(field: string): string | null {
  return CASE_RECEIPT_FIELDS.find((f) => f.field === field)?.form ?? null;
}
