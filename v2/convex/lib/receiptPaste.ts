/**
 * Pasting many receipt numbers at once: the switch, the limits and the reading of the pasted text, shared by
 * convex/receiptPaste.ts and the box on the dashboard.
 */
import { watchableReceipt } from "./uscisWatch";

/** Numbers one paste may carry. */
export const MAX_RECEIPTS_A_PASTE = 50;
/** Pasted numbers one account may follow, inside MAX_RECEIPTS_ON_SAVED_CASES for everything it follows. */
export const MAX_PASTED_RECEIPTS = 100;
/** The source a pasted number's watch carries. */
export const PASTE_SOURCE = "paste";

/**
 * On only once the Privacy Policy's "Receipt alerts" part says a pasted number starts at once
 * (src/lib/__tests__/policy-covers-switches.test.ts).
 */
export function receiptPasteOpen(): boolean {
  return process.env.RECEIPT_PASTE_OPEN === "on";
}

/** The receipt numbers in pasted text, each once, in order; a number typed with spaces or dashes inside is read too. */
export function receiptsInText(text: string): string[] {
  const seen = new Set<string>();
  // eslint-disable-next-line security/detect-unsafe-regex -- fixed counts, one optional character each: linear on any input
  for (const [found] of text.matchAll(/(?<![A-Za-z0-9])[A-Za-z]{3}(?:[ \t-]?\d){10}(?!\d)/g)) {
    const receipt = watchableReceipt(found);
    if (receipt) seen.add(receipt);
  }
  return [...seen];
}
