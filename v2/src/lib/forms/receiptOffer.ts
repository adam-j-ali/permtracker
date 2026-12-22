/**
 * What our records of USCIS's public pages offer a receipt typed into the case form: the day USCIS received it, for
 * the dates still empty, and the service center its letters name, for an I-140 with none picked. An offer only: a
 * person presses the button, a typed value is never replaced, and a receipt USCIS files under another form offers
 * nothing but that warning.
 */
import { PETITION_FORMS, RECEIPT_DATE_FIELDS } from "@convex/lib/receiptReconcile";
import { uscisFormOf } from "@convex/lib/roadNumbers";
import type { KnownReceipt } from "@/lib/myCase/fillFromDol";

/** The I-140's service center as the case stores it, by the letters its receipt starts with. */
const CENTER_OF_PREFIX: Readonly<Record<string, string>> = { SRC: "Texas", LIN: "Nebraska", WAC: "California", EAC: "Vermont" };

export type OfferField = "i140ReceiptNumber" | "i485ReceiptNumber";
const FORM_OF: Record<OfferField, string> = { i140ReceiptNumber: "I-140", i485ReceiptNumber: "I-485" };

export interface ReceiptOffer {
  /** USCIS files the receipt under this form, which isn't the box's. */
  wrongForm: string | null;
  /** The empty fields the record can fill, with their values. */
  fill: { field: string; value: string }[];
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === "";

export function receiptOffer(
  field: OfferField,
  typed: string,
  known: Pick<KnownReceipt, "form" | "receivedOn">,
  values: Readonly<Record<string, unknown>>,
): ReceiptOffer {
  const form = known.form ? uscisFormOf(known.form) : null;
  const fits = form === null || form === FORM_OF[field] || (field === "i140ReceiptNumber" && PETITION_FORMS.has(form));
  if (!fits) return { wrongForm: form, fill: [] };
  const fill: { field: string; value: string }[] = [];
  const keys = RECEIPT_DATE_FIELDS[field];
  // The filing day first: the form's own rules hold the receipt day to it.
  // A receipt whose form isn't known yet offers no date: the day might belong to another step.
  if (form !== null && known.receivedOn) {
    for (const key of [keys.filed, keys.receipt]) if (key && isEmpty(values[key])) fill.push({ field: key, value: known.receivedOn });
  }
  const center = CENTER_OF_PREFIX[typed.trim().slice(0, 3).toUpperCase()];
  if (field === "i140ReceiptNumber" && center && isEmpty(values.i140ServiceCenter)) fill.push({ field: "i140ServiceCenter", value: center });
  return { wrongForm: null, fill };
}
