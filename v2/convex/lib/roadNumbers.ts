/**
 * Where a number a person adds goes: their green card road (one road per person) or their own H-1B beside it. A DOL
 * number says what it is; a USCIS receipt doesn't say its form, so the person picks it once, unless our records know it.
 * An LCA number and an I-129 receipt go on the person's own H-1B, an I-129 picked as an O-1 petition on their O-1 road,
 * an I-765 picked as OPT on their OPT road and one picked as an H-4 spouse's on that road; an H-2A, H-2B or CW-1
 * application is a case of its own beside the road, for the worker it's for; a job order or an H-2B wage request is the
 * employer's alone, looked up, not added.
 */
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";
import { stateCaseNumber } from "../../src/lib/uscis/receipt";
import { SITE_URL } from "./links";
import { dolNumberKey, holdsWageRequest } from "./dolCaseNumber";
import { otherCaseForm, petitionFormOf, type CaseBasis, type NoGreenCardBasis } from "./perm/greenCard";

// The I-360 (EB-4, a special immigrant) and the I-526 (EB-5, an investor) are the road's petition too: their receipts
// go in the petition's slot beside the I-140's (petitionFormOf names the form). The I-821 is a TPS road's
// (convex/lib/tps.ts), the I-821D a DACA road's (convex/lib/daca.ts), the N-400 a naturalization road's
// (convex/lib/naturalization.ts), an I-129 picked as an O-1 petition ("I-129 O-1") the person's own O-1 road's
// (convex/lib/o1Road.ts), an I-765 picked as OPT ("I-765 OPT") their OPT road's (convex/lib/optRoad.ts), one
// picked as an H-4 spouse's ("I-765 H-4") their H-4 road's (convex/lib/h4Road.ts) and the I-751 an
// I-751 road's (convex/lib/i751Road.ts), each taken only while its switch is on (convex/lib/roadSwitches.ts). A pick of one form for one road names the form first, then
// the road: USCIS files it under the form alone (uscisFormOf). The I-485J, the I-485's Supplement J, goes on the case
// that holds the I-485, taken only while I485J_RECEIPTS_OPEN is on (convex/lib/i485jReceipts.ts).
export const ROAD_FORMS = [
  "I-140",
  "I-485",
  "I-485J",
  "I-765",
  "I-131",
  "I-130",
  "I-360",
  "I-526",
  "I-821",
  "I-821D",
  "N-400",
  "I-129 O-1",
  "I-765 OPT",
  "I-751",
  "I-765 H-4",
  "I-129F",
] as const;
export type RoadForm = (typeof ROAD_FORMS)[number];

/**
 * The form each road with no green card at its end is filed on: its receipt makes or lands on that road alone, and
 * never crosses to a green card road's forms (convex/lib/receiptReconcile.ts).
 */
export const OWN_ROAD_FORM = {
  tps: "I-821",
  daca: "I-821D",
  n400: "N-400",
  o1: "I-129 O-1",
  opt: "I-765 OPT",
  i751: "I-751",
  h4: "I-765 H-4",
  k1: "I-129F",
} as const satisfies Record<Exclude<NoGreenCardBasis, "other">, RoadForm>;

/** The road with no green card at its end a form is filed for, or null for a green card road's form. */
export function ownRoadOfForm(form: unknown): NoGreenCardBasis | null {
  const hit = (Object.entries(OWN_ROAD_FORM) as [NoGreenCardBasis, string][]).find(([, f]) => f === form);
  return hit ? hit[0] : null;
}

/** The form USCIS files a pick under, as its notices and case status name it: "I-129 O-1" is an I-129. */
export function uscisFormOf(form: string): string {
  return form.split(" ")[0] ?? form;
}

/** The form a case on a road with no green card at its end is filed on, as USCIS names it. A case on another form names its own. */
export function ownUscisFormOf(c: { caseBasis?: unknown; otherForm?: unknown }): string {
  return c.caseBasis === "other" ? otherCaseForm(c) : uscisFormOf(OWN_ROAD_FORM[c.caseBasis as Exclude<NoGreenCardBasis, "other">]);
}

/**
 * The road with no green card at its end that alone files a form as USCIS names it (the I-821 TPS's, the I-129 the
 * O-1's among the receipt fields a case keeps), or null for a form a green card road files too (the I-765).
 */
export function ownRoadOfUscisForm(form: unknown): NoGreenCardBasis | null {
  if (typeof form !== "string") return null;
  if (ROAD_FORMS.some((f) => ownRoadOfForm(f) === null && uscisFormOf(f) === form)) return null;
  const hit = (Object.entries(OWN_ROAD_FORM) as [NoGreenCardBasis, string][]).find(([, f]) => uscisFormOf(f) === form);
  return hit ? hit[0] : null;
}

/** The road with no green card at its end whose own form a receipt field holds, or null for a green card road's field. */
export function ownRoadOfReceiptField(field: string): NoGreenCardBasis | null {
  const hit = (Object.entries(OWN_ROAD_FORM) as [NoGreenCardBasis, RoadForm][]).find(([, f]) => RECEIPT_FIELD[f] === field);
  return hit ? hit[0] : null;
}

/**
 * The forms a road read from its own facts files beside its own: TPS's and DACA's work permit, filed with their form, and
 * a K-1's I-485 after the wedding, with the work permit and the travel document that ride on it.
 */
const OWN_ROAD_ALSO_FILES: Partial<Record<CaseBasis, readonly string[]>> = {
  tps: ["I-765"],
  daca: ["I-765"],
  k1: ["I-485", "I-765", "I-131"],
};

/** Whether a road files a form beside its own (OWN_ROAD_ALSO_FILES), so that form's receipt stays on it. */
export function ownRoadAlsoFiles(basis: CaseBasis, form: string): boolean {
  return OWN_ROAD_ALSO_FILES[basis]?.includes(form) ?? false;
}

/** The saved case's field each form's receipt fills. */
export const RECEIPT_FIELD = {
  "I-140": "i140ReceiptNumber",
  "I-485": "i485ReceiptNumber",
  "I-485J": "i485jReceiptNumber",
  "I-765": "eadReceiptNumber",
  "I-131": "apReceiptNumber",
  "I-130": "i130ReceiptNumber",
  "I-360": "i140ReceiptNumber",
  "I-526": "i140ReceiptNumber",
  "I-821": "i821ReceiptNumber",
  "I-821D": "i821dReceiptNumber",
  "N-400": "n400ReceiptNumber",
  "I-129 O-1": "o1ReceiptNumber",
  "I-765 OPT": "optReceiptNumber",
  "I-751": "i751ReceiptNumber",
  "I-765 H-4": "h4ReceiptNumber",
  "I-129F": "k1ReceiptNumber",
} as const satisfies Record<RoadForm, string>;
export type ReceiptField = (typeof RECEIPT_FIELD)[RoadForm];

/** The H-1B petition's form: its receipt goes on the person's own H-1B, never the green card road. */
export const VISA_FORMS = ["I-129"] as const;
export type VisaForm = (typeof VISA_FORMS)[number];
/** Every form the box's question offers: the road's, then the H-1B's. */
export const PICKABLE_FORMS = [...ROAD_FORMS, ...VISA_FORMS] as const;
export type PickableForm = RoadForm | VisaForm;

/**
 * Every pick USCIS files under one form, in the box's order: the I-129 is the H-1B's petition or an O-1's, the I-765 the
 * green card's work permit, OPT or an H-4 spouse's. A receipt our records know by its form alone is asked about when more than one of
 * these is open (src/components/dashboard/RoadNumberForm.tsx), so an O-1 petition never lands on the H-1B, nor OPT on
 * a green card road.
 */
export function picksFiledAs(form: string): PickableForm[] {
  return PICKABLE_FORMS.filter((f) => uscisFormOf(f) === form);
}

/** What each form is, in a reader's words. */
export const FORM_WORDS: Record<PickableForm, string> = {
  "I-129": "I-129, the H-1B petition",
  "I-140": "I-140, the immigrant petition",
  "I-485": "I-485, the green card application",
  "I-485J": "I-485J, the I-485's Supplement J",
  "I-765": "I-765, the work permit",
  "I-131": "I-131, the travel document",
  "I-130": "I-130, the family petition",
  "I-360": "I-360, the special immigrant petition",
  "I-526": "I-526, the investor petition",
  "I-821": "I-821, Temporary Protected Status",
  "I-821D": "I-821D, DACA",
  "N-400": "N-400, naturalization",
  "I-129 O-1": "I-129, an O-1 petition",
  "I-765 OPT": "I-765, OPT for an F-1 student",
  "I-751": "I-751, removing the conditions on a green card",
  "I-765 H-4": "I-765, an H-4 spouse's work permit",
  "I-129F": "I-129F, the K-1 fiancé(e) petition",
};

/** A number a saved case holds: a DOL case number or a USCIS receipt, named as the person's pages name it. */
export interface HeldNumber<Kind extends string = "case" | "receipt"> {
  label: string;
  value: string;
  kind: Kind;
  /** A receipt's form. */
  form?: string;
  /** Every field of the case that holds it: a wage request typed in its own box is carried into the DOL number's too. */
  fields: string[];
}

/** The same with the National Visa Center's number, for the account's own list. */
export type AccountNumber = HeldNumber<"case" | "receipt" | "visa">;

interface HeldField<Kind extends string> {
  field: string;
  kind: Kind;
  label?: string;
  form?: string;
}

/**
 * Every field a saved case keeps a number in, in the road's order, then the person's own H-1B's. The I-140's field
 * holds an EB-4's I-360 or an EB-5's I-526 (RECEIPT_FIELD), named by the case's category.
 */
const HELD_FIELDS: readonly HeldField<HeldNumber["kind"]>[] = [
  { field: "pwdCaseNumber", kind: "case", label: "Wage request" },
  { field: "eta9089CaseNumber", kind: "case", label: "PERM case" },
  { field: "caseNumber", kind: "case", label: "PERM case" },
  { field: "i130ReceiptNumber", kind: "receipt", form: "I-130" },
  { field: "i589ReceiptNumber", kind: "receipt", form: "I-589" },
  { field: "i821ReceiptNumber", kind: "receipt", form: "I-821" },
  { field: "i821dReceiptNumber", kind: "receipt", form: "I-821D" },
  { field: "n400ReceiptNumber", kind: "receipt", form: "N-400" },
  { field: "o1ReceiptNumber", kind: "receipt", form: "I-129" },
  { field: "optReceiptNumber", kind: "receipt", form: "I-765" },
  { field: "i751ReceiptNumber", kind: "receipt", form: "I-751" },
  { field: "h4ReceiptNumber", kind: "receipt", form: "I-765" },
  { field: "k1ReceiptNumber", kind: "receipt", form: "I-129F" },
  { field: "i140ReceiptNumber", kind: "receipt" },
  { field: "i485ReceiptNumber", kind: "receipt", form: "I-485" },
  { field: "i485jReceiptNumber", kind: "receipt", form: "I-485J" },
  { field: "eadReceiptNumber", kind: "receipt", form: "I-765" },
  { field: "apReceiptNumber", kind: "receipt", form: "I-131" },
  { field: "i730ReceiptNumber", kind: "receipt", form: "I-730" },
  { field: "i539ReceiptNumber", kind: "receipt", form: "I-539" },
  { field: "lcaCaseNumber", kind: "case", label: "LCA" },
  { field: "h1bReceiptNumber", kind: "receipt", form: "I-129" },
  { field: "h2CaseNumber", kind: "case", label: "Labor certification" },
  { field: "h2ReceiptNumber", kind: "receipt", form: "I-129" },
];

/** Two more that stay with the account: the Privacy Policy names them for the person's own case alone. */
const OWN_ALONE_FIELDS: readonly HeldField<AccountNumber["kind"]>[] = [
  { field: "i907ReceiptNumber", kind: "receipt", form: "I-907" },
  { field: "nvcCaseNumber", kind: "visa", label: "NVC case" },
];

/**
 * The numbers a saved case holds (an empty field left out), each once, with its name and, for a receipt, its form. A
 * number two fields hold is listed under the first, which names the step it's for.
 */
export function heldNumbersOf(c: Record<string, unknown>): HeldNumber[] {
  return numbersIn(c, HELD_FIELDS);
}

/** Every number a case holds, for its own account's list alone (convex/accountNumbers.ts), never a chat or a client. */
export function accountNumbersOf(c: Record<string, unknown>): AccountNumber[] {
  return numbersIn<AccountNumber["kind"]>(c, [...HELD_FIELDS, ...OWN_ALONE_FIELDS]);
}

function numbersIn<Kind extends string>(c: Record<string, unknown>, fields: readonly HeldField<Kind>[]): HeldNumber<Kind>[] {
  const petition = petitionFormOf({ ebCategory: typeof c.ebCategory === "string" ? (c.ebCategory as never) : undefined });
  const held = new Map<string, HeldNumber<Kind>>();
  for (const { field, kind, label, form } of fields) {
    const value = c[field];
    if (typeof value !== "string" || value.trim().length === 0) continue;
    const key = dolNumberKey(value);
    const before = held.get(key);
    if (before) {
      before.fields.push(field);
      continue;
    }
    if (kind !== "receipt") {
      // The DOL number's box holds the wage request until the PERM is filed.
      held.set(key, { label: field === "caseNumber" && holdsWageRequest(c) ? "Wage request" : label!, value, kind, fields: [field] });
      continue;
    }
    const f = form ?? petition;
    held.set(key, { label: `${f} receipt`, value, kind, form: f, fields: [field] });
  }
  return [...held.values()];
}

/**
 * The names people give a form instead of its number, each read as the form whose receipt it is: a work permit is an
 * I-765, an NIW an I-140, an O-1 or H-1B petition an I-129. Upper-cased, single spaces.
 */
const FORM_NAMES: Record<string, string> = {
  EAD: "I-765",
  "WORK PERMIT": "I-765",
  AP: "I-131",
  "ADVANCE PAROLE": "I-131",
  "TRAVEL DOCUMENT": "I-131",
  NIW: "I-140",
  "O-1": "I-129",
  O1: "I-129",
  "H-1B": "I-129",
  H1B: "I-129",
  ASYLUM: "I-589",
  TPS: "I-821",
  DACA: "I-821D",
  NATURALIZATION: "N-400",
  CITIZENSHIP: "N-400",
  OPT: "I-765",
  "SUPPLEMENT J": "I-485J",
};

/**
 * A USCIS form's own number ("I-485", "I-485J", "N-400"), however the dash and spaces were typed. Only the I- and N-
 * forms a receipt can be for: "EB-2" or "H-2" is a visa bulletin category or a visa, never a form.
 */
const FORM_NUMBER = /^([IN])[- ]?(\d{2,4}[A-Z]{0,2})$/;

/**
 * The form a reader's words name, as USCIS prints it: its number typed any way ("i485", "I 140") or a name people use
 * for it (FORM_NAMES). Null for anything else. Used where a receipt is followed or listed by its form (the Telegram bot).
 */
export function formOfWords(words: string): string | null {
  if (typeof words !== "string" || words.length > 40) return null;
  const plain = words.trim().toUpperCase().replace(/\s+/g, " ");
  const named = FORM_NAMES[plain];
  if (named) return named;
  const m = FORM_NUMBER.exec(plain);
  return m ? `${m[1]}-${m[2]}` : null;
}

export type RoadNumber =
  | { kind: "perm"; field: "caseNumber"; value: string }
  | { kind: "pwd"; field: "pwdCaseNumber"; value: string }
  | { kind: "receipt"; field: ReceiptField; value: string; form: RoadForm }
  | { kind: "lca"; field: "lcaCaseNumber"; value: string }
  | { kind: "visaReceipt"; field: "h1bReceiptNumber"; value: string; form: VisaForm }
  | { kind: "seasonal"; field: "h2CaseNumber"; value: string; caseType: SeasonalCaseType }
  | { kind: "nvc"; field: "nvcCaseNumber"; value: string }
  | { kind: "needsForm"; value: string }
  | { kind: "other"; message: string };

/** The case kind each program's application for a labor certification makes. */
const SEASONAL_CASE = { "H-300": "h2a", "H-400": "h2b", "C-500": "cw1" } as const;
export type SeasonalCaseType = (typeof SEASONAL_CASE)[keyof typeof SEASONAL_CASE];

const RECEIPT = /^[A-Z]{3}\d{10}$/;

/** A number as typed, placed on the road; `form` is the person's pick for a USCIS receipt. */
export function classifyRoadNumber(raw: string, form?: string | null): RoadNumber {
  if (typeof raw !== "string" || raw.length > 64) return { kind: "other", message: "That's longer than any case or receipt number." };
  const tight = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // The National Visa Center's case number has a receipt's shape (three letters, ten digits) and a consulate's letters:
  // the step after an approved petition when the green card comes from a consulate. A form the person picked wins.
  const nvc = form ? null : stateCaseNumber(raw);
  if (nvc) return { kind: "nvc", field: "nvcCaseNumber", value: nvc };
  if (RECEIPT.test(tight)) {
    if (form === "I-129") return { kind: "visaReceipt", field: "h1bReceiptNumber", value: tight, form: "I-129" };
    const f = ROAD_FORMS.find((x) => x === form);
    return f ? { kind: "receipt", field: RECEIPT_FIELD[f], value: tight, form: f } : { kind: "needsForm", value: tight };
  }
  const ref = normaliseFlagCaseNumber(raw);
  if (ref?.program === "perm") return { kind: "perm", field: "caseNumber", value: ref.caseNumber };
  // P-200 to P-203 are the visa jobs' wage requests: 44 of the newest 60,000 PERM filings name one (Dec 22 2026), and
  // those few still go in the case's own wage request field.
  if (ref?.program === "pwd" && /^P-20[0-3]-/.test(ref.caseNumber)) {
    return {
      kind: "other",
      message:
        "That's a wage request for an H-1B, H-1B1 or E-3 job, so it isn't a step of a green card. Look it up in the search box to follow it. If your PERM case used it, add it on the case under the wage request.",
    };
  }
  if (ref?.program === "pwd") return { kind: "pwd", field: "pwdCaseNumber", value: ref.caseNumber };
  if (ref?.program === "lca") return { kind: "lca", field: "lcaCaseNumber", value: ref.caseNumber };
  if (ref) {
    const application = (Object.entries(SEASONAL_CASE) as [string, SeasonalCaseType][]).find(([code]) => ref.caseNumber.startsWith(`${code}-`));
    if (application) return { kind: "seasonal", field: "h2CaseNumber", value: ref.caseNumber, caseType: application[1] };
    return {
      kind: "other",
      message: "That's your employer's job order or wage request, a step before the labor certification. Look it up in the search box, and add the certification's own number (H-300, H-400 or C-500) here.",
    };
  }
  return {
    kind: "other",
    message: "That isn't a DOL case number (like G-100-26059-671463) or a USCIS receipt (three letters and ten digits).",
  };
}

/**
 * Sign-up on the waiting side (or sign-in) with a number carried onto the person's road, for links in alert emails
 * and alert pages; src/lib/carriedCase.ts reads `road` on the other side. Null for a number that can't be a step of
 * a green card road (an LCA, an employer's H-2 filing), so those links simply don't appear.
 */
export function roadAuthUrl(path: "/signup" | "/login", raw: string): string | null {
  const placed = classifyRoadNumber(raw);
  if (placed.kind !== "perm" && placed.kind !== "pwd" && placed.kind !== "receipt" && placed.kind !== "needsForm") return null;
  const road = encodeURIComponent(placed.value);
  return path === "/signup" ? `${SITE_URL}/signup?side=waiting&road=${road}` : `${SITE_URL}/login?road=${road}`;
}
