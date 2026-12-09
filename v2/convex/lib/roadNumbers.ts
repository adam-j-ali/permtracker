/**
 * Where a number a person adds goes on their road (one road per person: the green card they're waiting on). A DOL
 * number says what it is; a USCIS receipt doesn't say its form, so the person picks it once. An LCA or an H-2 filing is
 * an employer's or a firm's, never a step of a person's green card road, so it's looked up, not added.
 */
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";

export const ROAD_FORMS = ["I-140", "I-485", "I-765", "I-131", "I-130"] as const;
export type RoadForm = (typeof ROAD_FORMS)[number];

/** The saved case's field each form's receipt fills. */
export const RECEIPT_FIELD = {
  "I-140": "i140ReceiptNumber",
  "I-485": "i485ReceiptNumber",
  "I-765": "eadReceiptNumber",
  "I-131": "apReceiptNumber",
  "I-130": "i130ReceiptNumber",
} as const satisfies Record<RoadForm, string>;
export type ReceiptField = (typeof RECEIPT_FIELD)[RoadForm];

/** What each form is, in a reader's words. */
export const FORM_WORDS: Record<RoadForm, string> = {
  "I-140": "I-140, the immigrant petition",
  "I-485": "I-485, the green card application",
  "I-765": "I-765, the work permit",
  "I-131": "I-131, the travel document",
  "I-130": "I-130, the family petition",
};

export type RoadNumber =
  | { kind: "perm"; field: "caseNumber"; value: string }
  | { kind: "pwd"; field: "pwdCaseNumber"; value: string }
  | { kind: "receipt"; field: ReceiptField; value: string; form: RoadForm }
  | { kind: "needsForm"; value: string }
  | { kind: "other"; message: string };

const RECEIPT = /^[A-Z]{3}\d{10}$/;

/** A number as typed, placed on the road; `form` is the person's pick for a USCIS receipt. */
export function classifyRoadNumber(raw: string, form?: string | null): RoadNumber {
  if (typeof raw !== "string" || raw.length > 64) return { kind: "other", message: "That's longer than any case or receipt number." };
  const tight = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (RECEIPT.test(tight)) {
    const f = ROAD_FORMS.find((x) => x === form);
    return f ? { kind: "receipt", field: RECEIPT_FIELD[f], value: tight, form: f } : { kind: "needsForm", value: tight };
  }
  const ref = normaliseFlagCaseNumber(raw);
  if (ref?.program === "perm") return { kind: "perm", field: "caseNumber", value: ref.caseNumber };
  if (ref?.program === "pwd") return { kind: "pwd", field: "pwdCaseNumber", value: ref.caseNumber };
  if (ref) {
    return {
      kind: "other",
      message: "That's an employer's filing (an LCA or an H-2 case), not a step of your green card. Look it up in the search box.",
    };
  }
  return {
    kind: "other",
    message: "That isn't a DOL case number (like G-100-26059-671463) or a USCIS receipt (three letters and ten digits).",
  };
}
