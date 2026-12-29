/**
 * Which of an account's saved cases a receipt read from the person's own USCIS account belongs to
 * (convex/uscisAccountReads.ts). Pure, so it's tested without Convex.
 *
 * HELD. A case whose receipt field already holds the receipt (CASE_RECEIPT_FIELDS, convex/lib/caseReceipts.ts, the one
 * list) is that receipt's case, whoever it's kept for: the number itself says which case it is. On the person's own
 * case, the day USCIS received it fills that field's empty receipt date, as it does for a receipt it fills.
 *
 * FILLED. Otherwise the receipt fills an empty field only on a case the server marked as the person's own (their road,
 * or a case of their own beside it: convex/myRoad.ts), never the sample, a closed case, a duplicate or a family
 * member's, and only where that case's road files the form at the step it's on (`slotFor`). Exactly one such case, or
 * none: an open case alone never proves whose receipt it is, and two that could both take it are never guessed between.
 * The day USCIS received it fills that field's receipt date (RECEIPT_DATE_FIELDS) when it's empty.
 *
 * CHOSEN. A receipt no case holds goes on the case the person picks for it (placeOnChosen), a client's included, when
 * that case's road files the form and its field for it is empty. A field that holds another receipt is never replaced.
 */
import { CASE_RECEIPT_FIELDS, receiptsOfCase } from "./caseReceipts";
import { caseBasisOf, hasNoGreenCard, otherFormNumber, type CaseBasis, type NoGreenCardBasis } from "./perm/greenCard";
import { PETITION_FORMS, RECEIPT_DATE_FIELDS } from "./receiptReconcile";
import { OWN_ROAD_FORM, ownRoadAlsoFiles, RECEIPT_FIELD, uscisFormOf } from "./roadNumbers";
import { ALL_CLOSED, closedRoadMessage, type SwitchedRoad } from "./roadSwitches";
import type { AccountRead } from "./uscisAccountReads";

export interface CaseLike {
  _id: string;
  caseStatus: string;
  isSample?: boolean;
  [field: string]: unknown;
}

export type Placement =
  | { kind: "held"; caseId: string }
  | { kind: "fill"; caseId: string; fields: Record<string, string> }
  | { kind: "none" };

/** The stages a green card road holds its I-485 (and the work permit and travel document filed with it) at: beside its petition, filed together, or after. */
const ADJUSTMENT_STAGES: Partial<Record<CaseBasis, ReadonlySet<string>>> = {
  employment: new Set(["i140", "i485"]),
  family: new Set(["i130", "i485"]),
  asylum: new Set(["i485"]),
};
/** A job road's petition is filed once DOL certifies the ETA 9089 (or at once on a road with no PERM), or is already in. */
const PETITION_STAGES: ReadonlySet<string> = new Set(["eta9089", "i140", "i485"]);
const I130_STAGES: ReadonlySet<string> = new Set(["i130", "i485", "consular"]);
const ADJUSTMENT_FORMS: ReadonlySet<string> = new Set(["I-485", "I-765", "I-131"]);

/**
 * The receipt field a form fills on a case, when the case's road files that form at the step it's on; null otherwise.
 * Supplement J (the I-485J) is a form of its own and fills nothing.
 */
export function slotFor(form: string, c: CaseLike): string | null {
  const basis = caseBasisOf(c as { caseBasis?: CaseBasis });
  // A case on any other form holds that form's receipt alone.
  if (basis === "other") return form === otherFormNumber((c as { otherForm?: unknown }).otherForm) ? "otherReceiptNumber" : null;
  if (hasNoGreenCard(c)) {
    // Each road with no green card files its own form (the I-129 an O-1's, the I-765 OPT's), and what it files beside it (a K-1's I-485).
    const own = OWN_ROAD_FORM[basis as Exclude<NoGreenCardBasis, "other">];
    if (uscisFormOf(own) === form) return RECEIPT_FIELD[own];
    return ADJUSTMENT_FORMS.has(form) && ownRoadAlsoFiles(basis, form) ? RECEIPT_FIELD[form as "I-485" | "I-765" | "I-131"] : null;
  }
  if (PETITION_FORMS.has(form)) return basis === "employment" && PETITION_STAGES.has(c.caseStatus) ? RECEIPT_FIELD["I-140"] : null;
  if (form === "I-130") return basis === "family" && I130_STAGES.has(c.caseStatus) ? RECEIPT_FIELD["I-130"] : null;
  if (ADJUSTMENT_FORMS.has(form)) {
    const atConsulate = c.greenCardPath === "consular" || c.caseStatus === "consular";
    return !atConsulate && ADJUSTMENT_STAGES[basis]?.has(c.caseStatus) ? RECEIPT_FIELD[form as "I-485" | "I-765" | "I-131"] : null;
  }
  return null;
}

/** The person's own live case, open, of a kind that's a road (never an H-1B), and not a family member's or a duplicate. */
function ownOpenRoad(c: CaseLike, open: Readonly<Record<SwitchedRoad, boolean>>): boolean {
  return (
    (c.ownRoad === true || c.ownCase === true) &&
    c.isSample !== true &&
    !c.householdRole &&
    !c.duplicateOf &&
    (c.caseType ?? "green-card") === "green-card" &&
    c.caseStatus !== "closed" &&
    c.caseStatus !== "complete" &&
    closedRoadMessage(c.caseBasis, open) === null
  );
}

/** What a receipt fills on a case: its field, and that field's receipt date when both are known and it's empty. */
function fieldsFor(field: string, read: Pick<AccountRead, "receipt" | "receivedOn">, c: CaseLike): Record<string, string> {
  const date = RECEIPT_DATE_FIELDS[field as (typeof CASE_RECEIPT_FIELDS)[number]["field"]]?.receipt;
  return { [field]: read.receipt, ...(date && read.receivedOn && empty(c[date]) ? { [date]: read.receivedOn } : {}) };
}

const empty = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** The case holding the receipt, with its empty receipt date filled when the case is the person's own. */
function heldBy(read: Pick<AccountRead, "receipt" | "receivedOn">, c: CaseLike): Placement | null {
  const held = receiptsOfCase(c as Record<string, string | undefined>).find((r) => r.receipt === read.receipt);
  if (!held) return null;
  const date = RECEIPT_DATE_FIELDS[held.field as (typeof CASE_RECEIPT_FIELDS)[number]["field"]]?.receipt;
  const own = (c.ownRoad === true || c.ownCase === true) && c.isSample !== true;
  return own && date && read.receivedOn && empty(c[date])
    ? { kind: "fill", caseId: c._id, fields: { [date]: read.receivedOn } }
    : { kind: "held", caseId: c._id };
}

/** Where a read receipt belongs among the account's saved cases, by the rule at the top of this file. */
export function placeRead(
  read: Pick<AccountRead, "receipt" | "form" | "receivedOn">,
  cases: readonly CaseLike[],
  open: Readonly<Record<SwitchedRoad, boolean>> = ALL_CLOSED,
): Placement {
  for (const c of cases) {
    const held = heldBy(read, c);
    if (held) return held;
  }
  if (!read.form) return { kind: "none" };
  const form = read.form;
  const fits = cases.flatMap((c) => {
    const field = ownOpenRoad(c, open) ? slotFor(form, c) : null;
    return field && empty(c[field]) ? [{ c, field }] : [];
  });
  if (fits.length !== 1) return { kind: "none" };
  const { c, field } = fits[0]!;
  return { kind: "fill", caseId: c._id, fields: fieldsFor(field, read, c) };
}

/** The receipt field a form has on a case's road, whatever step the case is on: the person says the receipt is its. */
function fieldOnRoad(form: string, c: CaseLike): string | null {
  const basis = caseBasisOf(c as { caseBasis?: CaseBasis });
  if (hasNoGreenCard(c)) return slotFor(form, c);
  if (PETITION_FORMS.has(form)) return basis === "employment" ? RECEIPT_FIELD["I-140"] : null;
  if (form === "I-130") return basis === "family" ? RECEIPT_FIELD["I-130"] : null;
  return ADJUSTMENT_FORMS.has(form) ? RECEIPT_FIELD[form as "I-485" | "I-765" | "I-131"] : null;
}

/** Where a receipt goes on the case the person picked for it, or why it can't. */
export function placeOnChosen(
  read: Pick<AccountRead, "receipt" | "form" | "receivedOn">,
  c: CaseLike,
): Placement | { kind: "refused"; why: "sample" | "form" | "taken" } {
  const held = heldBy(read, c);
  if (held) return held;
  if (c.isSample === true) return { kind: "refused", why: "sample" };
  const field = read.form && (c.caseType ?? "green-card") === "green-card" ? fieldOnRoad(read.form, c) : null;
  if (!field) return { kind: "refused", why: "form" };
  if (!empty(c[field])) return { kind: "refused", why: "taken" };
  return { kind: "fill", caseId: c._id, fields: fieldsFor(field, read, c) };
}
