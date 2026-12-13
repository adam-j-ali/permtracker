/**
 * Where a number a person adds goes: their green card road (one road per person) or their own H-1B beside it. A DOL
 * number says what it is; a USCIS receipt doesn't say its form, so the person picks it once, unless our records know it.
 * An LCA number and an I-129 receipt go on the person's own H-1B; an H-2 filing is an employer's, looked up, not added.
 */
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";

// The I-360 (EB-4, a special immigrant) and the I-526 (EB-5, an investor) are the road's petition too: their receipts
// go in the petition's slot beside the I-140's (petitionFormOf names the form).
export const ROAD_FORMS = ["I-140", "I-485", "I-765", "I-131", "I-130", "I-360", "I-526"] as const;
export type RoadForm = (typeof ROAD_FORMS)[number];

/** The saved case's field each form's receipt fills. */
export const RECEIPT_FIELD = {
  "I-140": "i140ReceiptNumber",
  "I-485": "i485ReceiptNumber",
  "I-765": "eadReceiptNumber",
  "I-131": "apReceiptNumber",
  "I-130": "i130ReceiptNumber",
  "I-360": "i140ReceiptNumber",
  "I-526": "i140ReceiptNumber",
} as const satisfies Record<RoadForm, string>;
export type ReceiptField = (typeof RECEIPT_FIELD)[RoadForm];

/** The H-1B petition's form: its receipt goes on the person's own H-1B, never the green card road. */
export const VISA_FORMS = ["I-129"] as const;
export type VisaForm = (typeof VISA_FORMS)[number];
/** Every form the box's question offers: the road's, then the H-1B's. */
export const PICKABLE_FORMS = [...ROAD_FORMS, ...VISA_FORMS] as const;
export type PickableForm = RoadForm | VisaForm;

/** What each form is, in a reader's words. */
export const FORM_WORDS: Record<PickableForm, string> = {
  "I-129": "I-129, the H-1B petition",
  "I-140": "I-140, the immigrant petition",
  "I-485": "I-485, the green card application",
  "I-765": "I-765, the work permit",
  "I-131": "I-131, the travel document",
  "I-130": "I-130, the family petition",
  "I-360": "I-360, the special immigrant petition",
  "I-526": "I-526, the investor petition",
};

export type RoadNumber =
  | { kind: "perm"; field: "caseNumber"; value: string }
  | { kind: "pwd"; field: "pwdCaseNumber"; value: string }
  | { kind: "receipt"; field: ReceiptField; value: string; form: RoadForm }
  | { kind: "lca"; field: "lcaCaseNumber"; value: string }
  | { kind: "visaReceipt"; field: "h1bReceiptNumber"; value: string; form: VisaForm }
  | { kind: "needsForm"; value: string }
  | { kind: "other"; message: string };

const RECEIPT = /^[A-Z]{3}\d{10}$/;

/** A number as typed, placed on the road; `form` is the person's pick for a USCIS receipt. */
export function classifyRoadNumber(raw: string, form?: string | null): RoadNumber {
  if (typeof raw !== "string" || raw.length > 64) return { kind: "other", message: "That's longer than any case or receipt number." };
  const tight = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (RECEIPT.test(tight)) {
    if (form === "I-129") return { kind: "visaReceipt", field: "h1bReceiptNumber", value: tight, form: "I-129" };
    const f = ROAD_FORMS.find((x) => x === form);
    return f ? { kind: "receipt", field: RECEIPT_FIELD[f], value: tight, form: f } : { kind: "needsForm", value: tight };
  }
  const ref = normaliseFlagCaseNumber(raw);
  if (ref?.program === "perm") return { kind: "perm", field: "caseNumber", value: ref.caseNumber };
  if (ref?.program === "pwd") return { kind: "pwd", field: "pwdCaseNumber", value: ref.caseNumber };
  if (ref?.program === "lca") return { kind: "lca", field: "lcaCaseNumber", value: ref.caseNumber };
  if (ref) {
    return {
      kind: "other",
      message: "That's an employer's H-2 filing, not a step of your own case. Look it up in the search box.",
    };
  }
  return {
    kind: "other",
    message: "That isn't a DOL case number (like G-100-26059-671463) or a USCIS receipt (three letters and ten digits).",
  };
}
