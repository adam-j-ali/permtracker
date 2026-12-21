/**
 * The receipt of an I-485's Supplement J (the I-485J, the job offer supplement for INA 204(j) portability), kept on the
 * case that holds the I-485: shown on its I-485 step, listed with the case's receipts and watched for USCIS's moves
 * like the I-485's own receipt. USCIS gives it a receipt of its own that looks like an I-485's; its decision shows on
 * the I-485's (src/lib/uscisSample.ts decidedOn).
 *
 * Closed until the Privacy Policy's receipt line names it: the switch is the Convex env var I485J_RECEIPTS_OPEN, set
 * with `npx convex env set I485J_RECEIPTS_OPEN on`; anything but "on" is off. While off, every save refuses it
 * (convex/cases.ts, an import, the road's number box in convex/myRoad.ts), a receipt USCIS files as an I-485J is never
 * moved into it (convex/lib/receiptReconcile.ts), and the pages ask i485jReceipts.isOpen before offering it.
 *
 * @module
 */

/** The case field that keeps it. */
export const I485J_RECEIPT_FIELD = "i485jReceiptNumber";

/** The form USCIS files it under, as its case status and our sample name it. */
export const I485J_FORM = "I-485J";

/** What a save that sends one is told while the switch is off. */
export const I485J_RECEIPTS_CLOSED = "An I-485J (Supplement J) receipt number can't be kept yet.";

/** Whether this deployment keeps an I-485J's receipt: only "on" opens it. Read from its env var, server side. */
export function i485jReceiptsOpen(): boolean {
  return process.env.I485J_RECEIPTS_OPEN === "on";
}

/**
 * Why a save can't keep what it sends, or null: a new I-485J receipt while the switch is off. A clear (null or an empty
 * string), an absent field, or the value the case already holds (`kept`) is always taken, so a save that leaves it
 * alone never fails on it: the case form sends every field it loaded back with each save, so a receipt kept while the
 * switch was on would otherwise refuse every later save of its case once the switch is off.
 */
export function i485jReceiptRefused(
  sent: { i485jReceiptNumber?: unknown },
  open: boolean,
  kept: { i485jReceiptNumber?: string | null } = {},
): string | null {
  if (open) return null;
  const value = sent.i485jReceiptNumber;
  if (typeof value !== "string" || value.trim() === "") return null;
  return value === kept.i485jReceiptNumber ? null : I485J_RECEIPTS_CLOSED;
}
