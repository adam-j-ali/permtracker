/**
 * Which of an account's saved cases a receipt read from the person's own USCIS account belongs to
 * (convex/uscisAccountReads.ts). Pure, so it's tested without Convex.
 *
 * HELD. A case whose receipt field already holds the receipt (CASE_RECEIPT_FIELDS, convex/lib/caseReceipts.ts, the one
 * list) is that receipt's case, whoever it's kept for: the number itself says which case it is.
 *
 * FILLED. Otherwise the receipt fills an empty field only on a case the server marked as the person's own (their road,
 * or a case of their own beside it: convex/myRoad.ts), never the sample, a closed case, a duplicate or a family
 * member's, and only where that case's road files the form at the step it's on (`slotFor`). Exactly one such case, or
 * none: an open case alone never proves whose receipt it is, and two that could both take it are never guessed between.
 * The day USCIS received it fills that field's receipt date (RECEIPT_DATE_FIELDS) when it's empty.
 */
import { CASE_RECEIPT_FIELDS, receiptsOfCase } from "./caseReceipts";
import { caseBasisOf, hasNoGreenCard, type CaseBasis, type NoGreenCardBasis } from "./perm/greenCard";
import { PETITION_FORMS, RECEIPT_DATE_FIELDS } from "./receiptReconcile";
import { OWN_ROAD_FORM, OWN_ROAD_WORK_PERMIT, RECEIPT_FIELD, uscisFormOf } from "./roadNumbers";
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
  if (hasNoGreenCard(c)) {
    // Each road with no green card files its own form (the I-129 an O-1's, the I-765 OPT's), and TPS and DACA their work permit.
    const own = OWN_ROAD_FORM[basis as NoGreenCardBasis];
    if (uscisFormOf(own) === form) return RECEIPT_FIELD[own];
    return form === "I-765" && OWN_ROAD_WORK_PERMIT.has(basis) ? RECEIPT_FIELD["I-765"] : null;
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

const empty = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** Where a read receipt belongs among the account's saved cases, by the rule at the top of this file. */
export function placeRead(
  read: Pick<AccountRead, "receipt" | "form" | "receivedOn">,
  cases: readonly CaseLike[],
  open: Readonly<Record<SwitchedRoad, boolean>> = ALL_CLOSED,
): Placement {
  const holder = cases.find((c) => receiptsOfCase(c as Record<string, string | undefined>).some((r) => r.receipt === read.receipt));
  if (holder) return { kind: "held", caseId: holder._id };
  if (!read.form) return { kind: "none" };
  const form = read.form;
  const fits = cases.flatMap((c) => {
    const field = ownOpenRoad(c, open) ? slotFor(form, c) : null;
    return field && empty(c[field]) ? [{ c, field }] : [];
  });
  if (fits.length !== 1) return { kind: "none" };
  const { c, field } = fits[0]!;
  const fields: Record<string, string> = { [field]: read.receipt };
  const date = RECEIPT_DATE_FIELDS[field as (typeof CASE_RECEIPT_FIELDS)[number]["field"]]?.receipt;
  if (date && read.receivedOn && empty(c[date])) fields[date] = read.receivedOn;
  return { kind: "fill", caseId: c._id, fields };
}
